import { useMemo, useState } from 'react'
import MonthNav from '../components/MonthNav'
import TransactionRow from '../components/TransactionRow'
import { PlusIcon, Button } from '../components/ui'
import { addMonths, money, monthName, sameMonth, startOfMonth } from '../lib/format'
import { cardColor, CATEGORIES, type Transaction } from '../lib/types'
import type { FinanceData } from '../lib/useFinanceData'

interface Props {
  data: FinanceData
  month: Date
  oldestMonth: Date
  onMonthChange(month: Date): void
  onEdit(tx: Transaction): void
  onAdd(): void
}

export default function Transactions({ data, month, oldestMonth, onMonthChange, onEdit, onAdd }: Props) {
  const [card, setCard] = useState<string | null>(null)
  const [category, setCategory] = useState<string | null>(null)
  const [query, setQuery] = useState('')

  const inMonth = useMemo(() => {
    const start = month.toISOString()
    const end = addMonths(month, 1).toISOString()
    return data.transactions.filter((t) => t.date >= start && t.date < end)
  }, [data.transactions, month])
  const monthLabel = sameMonth(month, startOfMonth()) ? 'החודש' : `ב${monthName(month)}`

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return inMonth.filter(
      (t) =>
        (!card || t.card === card) &&
        (!category || t.category === category) &&
        (!q || t.merchant.toLowerCase().includes(q) || t.notes.toLowerCase().includes(q)),
    )
  }, [inMonth, card, category, query])

  // Group by calendar day for scannability
  const groups = useMemo(() => {
    const out: { day: string; items: Transaction[]; total: number }[] = []
    for (const t of filtered) {
      const day = new Date(t.date).toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' })
      const last = out[out.length - 1]
      if (last?.day === day) { last.items.push(t); last.total += t.amount } else out.push({ day, items: [t], total: t.amount })
    }
    return out
  }, [filtered])

  const usedCategories = CATEGORIES.filter((c) => inMonth.some((t) => t.category === c.label))

  return (
    <div className="stack">
      <header className="page-head">
        <h1 className="page-title">עסקאות</h1>
        <Button small onClick={onAdd} className="desktop-only"><PlusIcon /> עסקה חדשה</Button>
      </header>

      <MonthNav selected={month} onChange={onMonthChange} oldest={oldestMonth} />

      <input className="search" type="search" placeholder="חיפוש לפי בית עסק או הערה" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="חיפוש" />

      <div className="chips" role="group" aria-label="סינון לפי כרטיס">
        <button className="chip" aria-pressed={card === null} onClick={() => setCard(null)}>כל הכרטיסים</button>
        {data.cards.map((c) => (
          <button key={c.id} className="chip" aria-pressed={card === c.name} onClick={() => setCard(card === c.name ? null : c.name)}>
            <span className="dot" style={{ background: c.color, marginInlineEnd: 6 }} aria-hidden />{c.name}
          </button>
        ))}
      </div>
      {usedCategories.length > 1 && (
        <div className="chips" role="group" aria-label="סינון לפי קטגוריה">
          <button className="chip" aria-pressed={category === null} onClick={() => setCategory(null)}>הכל</button>
          {usedCategories.map((c) => (
            <button key={c.key} className="chip" aria-pressed={category === c.label} onClick={() => setCategory(category === c.label ? null : c.label)}>
              {c.emoji} {c.label}
            </button>
          ))}
        </div>
      )}

      <section className="card" style={{ paddingTop: 6 }}>
        {filtered.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">🔍</div>
            {data.transactions.length === 0 ? 'אין עסקאות עדיין.' : inMonth.length === 0 ? `אין עסקאות ${monthLabel}.` : 'לא נמצאו עסקאות שמתאימות לסינון.'}
          </div>
        ) : (
          groups.map((g) => (
            <div key={g.day}>
              <div className="day-head" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>{g.day}</span><span className="num">{money(g.total)}</span>
              </div>
              <div className="tx-list">
                {g.items.map((t) => <TransactionRow key={t.id} tx={t} color={cardColor(data.cards, t.card)} showDate={false} onClick={() => onEdit(t)} />)}
              </div>
            </div>
          ))
        )}
      </section>
      {filtered.length > 0 && (
        <p className="muted small" style={{ textAlign: 'center' }}>
          {filtered.length} עסקאות {monthLabel} · סה"כ {money(filtered.reduce((s, t) => s + t.amount, 0))}
        </p>
      )}
    </div>
  )
}
