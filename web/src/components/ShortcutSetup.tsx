import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Banner, Button } from './ui'

const FUNCTION_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/log-transaction`

interface TokenStatus {
  created_at: string
  last_used_at: string | null
}

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })

const code = { color: 'var(--green)', fontSize: 12 } as const

/**
 * Connects the iOS Shortcuts "Wallet" automation: creates a personal link to the
 * log-transaction Edge Function and explains how to set the automation up.
 * Only a hash of the token is stored, so the link is shown once, right after creating it.
 */
export default function ShortcutSetup() {
  const [status, setStatus] = useState<TokenStatus | null | undefined>(undefined)
  const [reloadKey, setReloadKey] = useState(0)
  const [link, setLink] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    supabase.rpc('shortcut_token_status').then(({ data, error }) => {
      if (cancelled) return
      if (error) setError('לא הצלחנו לטעון את מצב החיבור.')
      setStatus((data as TokenStatus[] | null)?.[0] ?? null)
    })
    return () => { cancelled = true }
  }, [reloadKey])

  async function createLink() {
    if (status && !window.confirm('ליצור קישור חדש? הקישור הקודם יפסיק לעבוד, וצריך להדביק את החדש בקיצור הדרך.')) return
    setBusy(true)
    setError(null)
    const { data, error } = await supabase.rpc('create_shortcut_token')
    setBusy(false)
    if (error || typeof data !== 'string') {
      setError('יצירת הקישור נכשלה. נסה שוב.')
      return
    }
    setLink(`${FUNCTION_URL}?token=${data}`)
    setCopied(false)
    setReloadKey((k) => k + 1)
  }

  async function disconnect() {
    if (!window.confirm('לנתק את הקליטה האוטומטית? קיצור הדרך יפסיק לרשום עסקאות.')) return
    setBusy(true)
    const { error } = await supabase.rpc('delete_shortcut_token')
    setBusy(false)
    if (error) {
      setError('הניתוק נכשל. נסה שוב.')
      return
    }
    setLink(null)
    setReloadKey((k) => k + 1)
  }

  async function copy() {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
    } catch {
      setError('ההעתקה נכשלה. סמן את הקישור והעתק אותו ידנית.')
    }
  }

  return (
    <section className="list">
      <div className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
        <span className="small">
          כל תשלום ב-Apple Pay יירשם כאן אוטומטית, דרך אוטומציה באפליקציית קיצורים באייפון. לא צריך להתקין אפליקציה.
        </span>

        {status === undefined && <span className="muted small">בודק…</span>}
        {status && (
          <span className="small">
            <span className="live-dot on" aria-hidden /> מחובר מאז {dateTime(status.created_at)}
            {' · '}
            {status.last_used_at ? `עסקה אחרונה נקלטה ב-${dateTime(status.last_used_at)}` : 'עוד לא נקלטו עסקאות'}
          </span>
        )}

        {link && (
          <div className="stack" style={{ gap: 8 }}>
            <Banner kind="success">הקישור מוצג רק עכשיו. העתק אותו והדבק בקיצור הדרך, ושמור עליו כמו על סיסמה.</Banner>
            <code className="ltr" style={{ ...code, display: 'block', wordBreak: 'break-all', userSelect: 'all' }}>{link}</code>
            <Button small onClick={copy}>{copied ? 'הועתק ✓' : 'העתק קישור'}</Button>
          </div>
        )}

        {error && <Banner kind="error">{error}</Banner>}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button small variant={status ? 'ghost' : 'primary'} loading={busy} onClick={createLink}>
            {status ? 'צור קישור חדש' : 'צור קישור'}
          </Button>
          {status && <Button small variant="ghost" disabled={busy} onClick={disconnect}>נתק</Button>}
        </div>
      </div>

      <details className="list-row small" style={{ display: 'block' }}>
        <summary style={{ cursor: 'pointer' }}>איך מגדירים את קיצור הדרך</summary>
        <ol style={{ paddingInlineStart: 20, margin: '10px 0 0', display: 'grid', gap: 8 }}>
          <li>לוחצים כאן על "צור קישור" ומעתיקים אותו.</li>
          <li>באייפון פותחים את אפליקציית קיצורים, עוברים ללשונית אוטומציה ולוחצים על +.</li>
          <li>בוחרים בטריגר ארנק, מסמנים את הכרטיסים, בוחרים "הפעל מיד" ולוחצים "הבא". אחר כך בוחרים "אוטומציה ריקה חדשה".</li>
          <li>
            מוסיפים את הפעולה לקבלת תוכן של כתובת, ומדביקים את הקישור במקום המילה URL:
            <code className="ltr" style={{ ...code, display: 'block' }}>Get Contents of URL</code>
          </li>
          <li>
            לוחצים על החץ שליד הקישור. בשיטה בוחרים POST, ובגוף הבקשה בוחרים JSON.
          </li>
          <li>
            מוסיפים שלושה שדות מסוג טקסט. בכל שדה כותבים את המפתח, ובערך בוחרים "קלט קיצור הדרך" ואז את הנתון המתאים:
            <code className="ltr" style={{ ...code, display: 'block', whiteSpace: 'pre' }}>
              {'amount   ← Amount\nmerchant ← Merchant\ncard     ← Card'}
            </code>
          </li>
          <li>כדי לקבל אישור אחרי כל תשלום, אפשר להוסיף בסוף את הפעולה "הצג הודעה" עם התוכן שהתקבל.</li>
        </ol>
        <p className="muted" style={{ marginTop: 10 }}>
          כדי לבדוק בלי לשלם, אפשר ליצור קיצור רגיל עם אותה פעולה ולהקליד ערכים לדוגמה. כרטיס שהאפליקציה לא מכירה נרשם כישראכארט, ושמו המקורי נשמר בהערות.
        </p>
      </details>
    </section>
  )
}
