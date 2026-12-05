import { addMonths, monthYear, sameMonth, startOfMonth } from '../lib/format'

interface Props {
  selected: Date
  onChange(month: Date): void
  /** First month that has data; can't go back past it. */
  oldest: Date
}

/** "›  דצמבר 2026  ‹" – shared by the home and transactions pages. */
export default function MonthNav({ selected, onChange, oldest }: Props) {
  const thisMonth = startOfMonth()
  const isCurrent = sameMonth(selected, thisMonth)
  const canGoBack = selected > oldest

  return (
    <nav className="month-nav" aria-label="מעבר בין חודשים">
      <button className="icon-btn" onClick={() => onChange(addMonths(selected, -1))} disabled={!canGoBack} aria-label="החודש הקודם">
        <Chevron dir="right" />
      </button>
      <button className="month-nav-label" onClick={() => onChange(thisMonth)} disabled={isCurrent} aria-live="polite">
        {monthYear(selected)}
        {/* Always rendered so the page doesn't jump when it appears. */}
        <span className="month-nav-today" style={{ visibility: isCurrent ? 'hidden' : 'visible' }} aria-hidden={isCurrent}>
          חזרה לחודש הנוכחי
        </span>
      </button>
      <button className="icon-btn" onClick={() => onChange(addMonths(selected, 1))} disabled={isCurrent} aria-label="החודש הבא">
        <Chevron dir="left" />
      </button>
    </nav>
  )
}

function Chevron({ dir }: { dir: 'left' | 'right' }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={dir === 'right' ? 'M9 6l6 6-6 6' : 'M15 6l-6 6 6 6'} />
    </svg>
  )
}
