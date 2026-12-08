import { useState, type FormEvent } from 'react'
import type { FinanceData } from '../lib/useFinanceData'
import type { Card } from '../lib/types'
import { Banner, Button } from './ui'

/** Settings section: rename, add and delete cards. */
export default function CardsManager({ data }: { data: FinanceData }) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const countByCard = (name: string) => data.transactions.filter((t) => t.card === name).length

  async function remove(card: Card) {
    if (!window.confirm(`למחוק את הכרטיס "${card.name}"?`)) return
    setError(null)
    try {
      await data.deleteCard(card.id)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <section className="list">
      {data.cards.map((card) =>
        editingId === card.id ? (
          <NameForm
            key={card.id}
            color={card.color}
            initial={card.name}
            submitLabel="שמור"
            onSubmit={async (name) => {
              await data.renameCard(card.id, name)
              setEditingId(null)
            }}
            onCancel={() => setEditingId(null)}
          />
        ) : (
          <div className="list-row" key={card.id}>
            <span className="dot dot-lg" style={{ background: card.color }} aria-hidden />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="ellipsis" style={{ display: 'block' }}>{card.name}</span>
              <span className="muted small">
                {countByCard(card.name)} עסקאות
                {card.wallet_name && card.wallet_name !== card.name && <> · בארנק: <span dir="auto">{card.wallet_name}</span></>}
              </span>
            </span>
            <Button small variant="ghost" onClick={() => { setError(null); setAdding(false); setEditingId(card.id) }}>שינוי שם</Button>
            {data.cards.length > 1 && (
              <button className="icon-btn" onClick={() => void remove(card)} aria-label={`מחיקת הכרטיס ${card.name}`}>
                <TrashIcon />
              </button>
            )}
          </div>
        ),
      )}

      {adding ? (
        <NameForm
          color="var(--text-3)"
          initial=""
          placeholder="שם הכרטיס, למשל: פועלים"
          submitLabel="הוסף"
          onSubmit={async (name) => {
            await data.addCard(name)
            setAdding(false)
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <button className="list-row" onClick={() => { setError(null); setEditingId(null); setAdding(true) }}>
          <span className="add-icon" aria-hidden>+</span>
          <span style={{ flex: 1, color: 'var(--green)', fontWeight: 600 }}>הוספת כרטיס</span>
        </button>
      )}

      {error && <div className="list-row"><Banner kind="error">{error}</Banner></div>}
      <div className="list-row muted small">
        תשלום ב-Apple Pay מכרטיס חדש מוסיף אותו לכאן אוטומטית. אפשר לשנות לו שם בחופשיות: הוא ימשיך להיות מזוהה לפי השם שלו בארנק, וכל העסקאות שלו יתעדכנו.
      </div>
    </section>
  )
}

function NameForm({
  color, initial, placeholder, submitLabel, onSubmit, onCancel,
}: {
  color: string
  initial: string
  placeholder?: string
  submitLabel: string
  onSubmit(name: string): Promise<void>
  onCancel(): void
}) {
  const [name, setName] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    setBusy(true)
    setError(null)
    try {
      await onSubmit(name)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <form className="list-row" onSubmit={submit} style={{ flexWrap: 'wrap' }}>
      <span className="dot dot-lg" style={{ background: color }} aria-hidden />
      <input
        className="input input-inline"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={placeholder}
        maxLength={40}
        autoFocus
        aria-label="שם הכרטיס"
      />
      <div style={{ display: 'flex', gap: 8, width: '100%' }}>
        <Button small type="submit" loading={busy} disabled={!name.trim()} style={{ flex: 1 }}>{submitLabel}</Button>
        <Button small type="button" variant="ghost" onClick={onCancel} disabled={busy} style={{ flex: 1 }}>ביטול</Button>
      </div>
      {error && <div style={{ width: '100%' }}><Banner kind="error">{error}</Banner></div>}
    </form>
  )
}

function TrashIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
    </svg>
  )
}
