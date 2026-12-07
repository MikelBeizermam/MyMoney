import { useEffect, useState } from 'react'
import { disablePush, enablePush, getPushStatus, sendTestPush, type PushStatus } from '../lib/push'
import { Banner, Button } from './ui'

/** Settings section: MyMoney notifications (with the app icon) for every Apple Pay payment. */
export default function NotificationsSetup() {
  const [status, setStatus] = useState<PushStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    getPushStatus().then((s) => { if (!cancelled) setStatus(s) }).catch(() => { if (!cancelled) setStatus('unsupported') })
    return () => { cancelled = true }
  }, [])

  async function run(action: () => Promise<PushStatus>, success?: string) {
    setBusy(true)
    setMessage(null)
    try {
      const next = await action()
      setStatus(next)
      if (next === 'on' && success) setMessage({ kind: 'success', text: success })
      if (next === 'denied') setMessage({ kind: 'error', text: 'ההתראות חסומות. אפשר להפעיל אותן בהגדרות של האייפון ← התראות ← MyMoney.' })
    } catch (err) {
      setMessage({ kind: 'error', text: (err as Error).message || 'משהו השתבש. נסה שוב.' })
    } finally {
      setBusy(false)
    }
  }

  async function test() {
    setBusy(true)
    setMessage(null)
    try {
      const { sent } = await sendTestPush()
      setMessage(sent > 0
        ? { kind: 'success', text: 'נשלחה התראת ניסיון. היא אמורה להופיע בעוד כמה שניות.' }
        : { kind: 'error', text: 'לא נמצא מכשיר פעיל. כבה והפעל מחדש את ההתראות.' })
    } catch (err) {
      setMessage({ kind: 'error', text: (err as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="list">
      <div className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
        <span className="small">
          בכל תשלום ב-Apple Pay תקבל התראה של MyMoney עם הסכום, בית העסק והכרטיס.
        </span>

        {status === null && <span className="muted small">בודק…</span>}
        {status === 'needs-home-screen' && (
          <Banner kind="error">כדי לקבל התראות צריך לפתוח את MyMoney מהאייקון שבמסך הבית, ולא מספארי.</Banner>
        )}
        {status === 'unsupported' && (
          <Banner kind="error">הדפדפן הזה לא תומך בהתראות. באייפון צריך iOS 16.4 ומעלה ולפתוח את MyMoney ממסך הבית.</Banner>
        )}
        {status === 'denied' && !message && (
          <Banner kind="error">ההתראות חסומות. אפשר להפעיל אותן בהגדרות של האייפון ← התראות ← MyMoney.</Banner>
        )}
        {status === 'on' && (
          <span className="small"><span className="live-dot on" aria-hidden /> ההתראות פעילות במכשיר הזה</span>
        )}

        {message && <Banner kind={message.kind}>{message.text}</Banner>}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {(status === 'off' || status === 'denied') && (
            <Button small loading={busy} onClick={() => run(enablePush, 'ההתראות הופעלו ✓')}>הפעלת התראות</Button>
          )}
          {status === 'on' && (
            <>
              <Button small loading={busy} onClick={test}>שליחת התראת ניסיון</Button>
              <Button small variant="ghost" disabled={busy} onClick={() => run(disablePush)}>כיבוי</Button>
            </>
          )}
        </div>
      </div>
      <div className="list-row muted small">
        אחרי שההתראות פועלות, אפשר למחוק מהאוטומציה בקיצורים את הפעולה "הצג הודעה", כדי לא לקבל שתי הודעות על כל תשלום.
      </div>
    </section>
  )
}
