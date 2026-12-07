import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { Banner, Button, Modal } from '../components/ui'
import type { FinanceData } from '../lib/useFinanceData'
import NewPasswordModal from './NewPasswordModal'
import ShortcutSetup from '../components/ShortcutSetup'
import CardsManager from '../components/CardsManager'
import NotificationsSetup from '../components/NotificationsSetup'

export default function Settings({ data }: { data: FinanceData }) {
  const auth = useAuth()
  const [changePassword, setChangePassword] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [signingOut, setSigningOut] = useState(false)

  async function signOut() {
    if (!window.confirm('להתנתק מהחשבון? הנתונים שמורים בענן ויחזרו כשתתחבר שוב.')) return
    setSigningOut(true)
    await auth.signOut()
  }

  return (
    <div className="stack">
      <header className="page-head"><h1 className="page-title">הגדרות</h1></header>

      <p className="section-label">החשבון שלי</p>
      <section className="list">
        <div className="list-row">
          <span className="avatar" aria-hidden>{auth.displayName.charAt(0).toUpperCase()}</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <strong style={{ display: 'block' }}>{auth.displayName}</strong>
            <span className="muted small ltr" style={{ display: 'block' }}>{auth.user?.email}</span>
          </span>
        </div>
        <button className="list-row" onClick={() => setChangePassword(true)}>🔑 <span style={{ flex: 1 }}>שינוי סיסמה</span><span className="muted">‹</span></button>
      </section>

      <p className="section-label">הכרטיסים שלי</p>
      <CardsManager data={data} />

      <p className="section-label">סנכרון</p>
      <section className="list">
        <div className="list-row">
          <span className={`live-dot${data.live ? ' on' : ''}`} aria-hidden />
          <span style={{ flex: 1 }}>{data.live ? 'מחובר בזמן אמת' : 'מתחבר…'}</span>
          <Button small variant="ghost" onClick={() => void data.reload()}>רענן</Button>
        </div>
        <div className="list-row muted small">שינויים שתעשה כאן מופיעים מיד באפליקציית האייפון, ולהפך.</div>
      </section>

      <p className="section-label">קליטה אוטומטית מ-Apple Pay</p>
      <ShortcutSetup />

      <p className="section-label">התראות</p>
      <NotificationsSetup />

      <section className="stack" style={{ marginTop: 8 }}>
        <Button variant="ghost" block loading={signingOut} onClick={signOut}>התנתקות</Button>
        <Button variant="danger" block onClick={() => setConfirmDelete(true)}>מחיקת חשבון</Button>
      </section>

      <p className="muted small" style={{ textAlign: 'center', marginTop: 8 }}>
        MyMoney Web · <a href="https://github.com/MikelBeizermam/MyMoney" target="_blank" rel="noreferrer">GitHub</a>
      </p>

      {changePassword && <NewPasswordModal context="change" onClose={() => setChangePassword(false)} />}
      {confirmDelete && <DeleteAccountModal onClose={() => setConfirmDelete(false)} />}
    </div>
  )
}

const COUNTDOWN_SECONDS = 5

function DeleteAccountModal({ onClose }: { onClose(): void }) {
  const auth = useAuth()
  const [secondsLeft, setSecondsLeft] = useState(COUNTDOWN_SECONDS)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The delete button unlocks only after a visible 5…1 countdown, so it can't be hit by accident.
  useEffect(() => {
    if (secondsLeft <= 0) return
    const timer = window.setTimeout(() => setSecondsLeft((s) => s - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [secondsLeft])

  async function remove() {
    setBusy(true)
    setError(null)
    try {
      await auth.deleteAccount()
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  const locked = secondsLeft > 0
  return (
    <Modal title="מחיקת חשבון" onClose={onClose}>
      <div className="stack">
        <Banner kind="error">
          החשבון וכל העסקאות, הכרטיסים ויעדי החיסכון יימחקו לצמיתות, מהאתר ומהאייפון. אי אפשר לבטל את הפעולה.
        </Banner>
        {locked && (
          <div className="countdown" aria-live="polite">
            <span className="countdown-num num">{secondsLeft}</span>
            <span className="muted small">הכפתור יופעל בעוד {secondsLeft} שניות</span>
          </div>
        )}
        {error && <Banner kind="error">{error}</Banner>}
        <Button variant="danger" block loading={busy} disabled={locked} onClick={remove}>
          {locked ? `מחק את החשבון לצמיתות (${secondsLeft})` : 'מחק את החשבון לצמיתות'}
        </Button>
        <Button variant="ghost" block onClick={onClose}>ביטול</Button>
      </div>
    </Modal>
  )
}
