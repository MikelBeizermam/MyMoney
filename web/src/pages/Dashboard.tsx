import { useMemo, useState } from 'react'
import TransactionRow from '../components/TransactionRow'
import { addMonths, money, monthName, monthYear, sameMonth, startOfMonth } from '../lib/format'
import { cardColor, categoryByLabel, UNKNOWN_CARD_COLOR, type Transaction } from '../lib/types'
import type { FinanceData } from '../lib/useFinanceData'

interface Props {
  data: FinanceData
  name: string
  onEdit(tx: Transaction): void
  onSeeAll(): void
}

export default function Dashboard({ data, name, onEdit, onSeeAll }: Props) {
  const { transactions, goal, cards } = data
  const thisMonth = startOfMonth()
  const [selected, setSelected] = useState(thisMonth)
  const isCurrent = sameMonth(selected, thisMonth)

  // Can go back to the month of the oldest transaction, and forward up to the current month.
  const oldest = transactions.length > 0 ? startOfMonth(new Date(transactions[transactions.length - 1].date)) : thisMonth
  const canGoBack = selected > oldest
  const canGoForward = !isCurrent

  const month = useMemo(() => {
    const start = selected.toISOString()
    const end = addMonths(selected, 1).toISOString()
    return transactions.filter((t) => t.date >= start && t.date < end)
  }, [transactions, selected])

  const total = month.reduce((s, t) => s + t.amount, 0)
  const byCard = cards.map((c) => ({ key: c.id, name: c.name, color: c.color, total: month.filter((t) => t.card === c.name).reduce((s, t) => s + t.amount, 0) }))
  // Transactions whose card is no longer in the list still count, under "other".
  const otherTotal = month.filter((t) => !cards.some((c) => c.name === t.card)).reduce((s, t) => s + t.amount, 0)
  if (otherTotal > 0) byCard.push({ key: 'other', name: 'כרטיס אחר', color: UNKNOWN_CARD_COLOR, total: otherTotal })
  const byCategory = useMemo(() => {
    const map = new Map<string, number>()
    for (const t of month) map.set(t.category, (map.get(t.category) ?? 0) + t.amount)
    return [...map.entries()].sort((a, b) => b[1] - a[1])
  }, [month])
  const max = byCategory[0]?.[1] ?? 0
  const safe = goal ? goal.monthly_income * (1 - goal.savings_target_percent) - total : null
  const inMonth = isCurrent ? 'החודש' : `ב${monthName(selected)}`

  return (
    <div className="stack">
      <header className="page-head">
        <h1 className="page-title">שלום{name ? ` ${name}` : ''} 👋</h1>
      </header>

      <nav className="month-nav" aria-label="מעבר בין חודשים">
        <button className="icon-btn" onClick={() => setSelected(addMonths(selected, -1))} disabled={!canGoBack} aria-label="החודש הקודם">
          <Chevron dir="right" />
        </button>
        <button className="month-nav-label" onClick={() => setSelected(thisMonth)} disabled={isCurrent} aria-live="polite">
          {monthYear(selected)}
          {/* Always rendered so the page doesn't jump when it appears. */}
          <span className="month-nav-today" style={{ visibility: isCurrent ? 'hidden' : 'visible' }} aria-hidden={isCurrent}>חזרה לחודש הנוכחי</span>
        </button>
        <button className="icon-btn" onClick={() => setSelected(addMonths(selected, 1))} disabled={!canGoForward} aria-label="החודש הבא">
          <Chevron dir="left" />
        </button>
      </nav>

      <section className="card hero" aria-label={`סיכום ${monthYear(selected)}`}>
        <p className="hero-label">סה"כ הוצאות {inMonth}</p>
        <p className="hero-amount num">{money(total)}</p>
        <p className="muted small">{month.length} עסקאות</p>
      </section>

      <div className="grid-2">
        {byCard.map((c) => (
          <div className="tile" key={c.key}>
            <p className="tile-label"><span className="dot" style={{ background: c.color }} aria-hidden /><span className="ellipsis">{c.name}</span></p>
            <p className="tile-value num">{money(c.total)}</p>
          </div>
        ))}
      </div>

      {safe !== null && (
        <div className="tile">
          <p className="tile-label">{isCurrent ? 'בטוח להוציא עוד החודש' : `נשאר מהתקציב ${inMonth}`}</p>
          <p className="tile-value num" style={{ color: safe >= 0 ? 'var(--green)' : 'var(--red)' }}>
            {safe >= 0 ? money(safe) : `חריגה של ${money(-safe)}`}
          </p>
        </div>
      )}

      {byCategory.length > 0 && (
        <section className="card" aria-labelledby="cat-title">
          <h2 className="card-title" id="cat-title">הוצאות לפי קטגוריה</h2>
          <CategoryBars rows={byCategory} max={max} total={total} />
        </section>
      )}

      <section className="card" aria-labelledby="recent-title">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <h2 className="card-title" id="recent-title">{isCurrent ? 'עסקאות אחרונות' : `עסקאות ${inMonth}`}</h2>
          {month.length > 5 && <button className="link" onClick={onSeeAll}>הכל</button>}
        </div>
        {month.length === 0 ? (
          <div className="empty">
            <div className="empty-icon">💳</div>
            {transactions.length === 0
              ? 'אין עסקאות עדיין. הוסף עסקה ראשונה, והיא תופיע גם באייפון.'
              : `אין עסקאות ${inMonth}.`}
          </div>
        ) : (
          <div className="tx-list">
            {month.slice(0, 5).map((t) => <TransactionRow key={t.id} tx={t} color={cardColor(cards, t.card)} onClick={() => onEdit(t)} />)}
          </div>
        )}
      </section>
    </div>
  )
}

/** Horizontal bars, one series → one hue. Category identity is carried by the label, not by color. */
function CategoryBars({ rows, max, total }: { rows: [string, number][]; max: number; total: number }) {
  const [hover, setHover] = useState<string | null>(null)
  return (
    <div className="bars" role="list">
      {rows.map(([label, amount]) => {
        const cat = categoryByLabel(label)
        const pct = total > 0 ? Math.round((amount / total) * 100) : 0
        return (
          <div
            key={label} className="bar-row" role="listitem" tabIndex={0}
            aria-label={`${cat.label}: ${money(amount)}, ${pct}% מההוצאות`}
            onMouseEnter={() => setHover(label)} onMouseLeave={() => setHover(null)}
            onFocus={() => setHover(label)} onBlur={() => setHover(null)}
          >
            <span className="bar-label">{cat.emoji} {cat.label}</span>
            <span className="bar-track"><span className="bar-fill" style={{ width: `${Math.max(2, (amount / max) * 100)}%`, display: 'block' }} /></span>
            <span className="bar-value num">{money(amount)}</span>
            {hover === label && (
              <span className="tooltip" role="tooltip">
                <strong>{cat.label}</strong> · {money(amount)} · {pct}% מהחודש
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

function Chevron({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={dir === 'right' ? 'M9 6l6 6-6 6' : 'M15 6l-6 6 6 6'} />
    </svg>
  )
}
