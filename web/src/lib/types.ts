// Shared domain types. String values match the iOS app's raw values exactly,
// because both clients read and write the same Supabase rows.

export type CategoryKey =
  | 'supermarket' | 'restaurants' | 'fuel' | 'health' | 'shopping'
  | 'entertainment' | 'education' | 'housing' | 'coffee' | 'other'

export const CATEGORIES: { key: CategoryKey; label: string; emoji: string }[] = [
  { key: 'supermarket',   label: 'סופרמרקט',          emoji: '🛒' },
  { key: 'restaurants',   label: 'מסעדות',            emoji: '🍔' },
  { key: 'fuel',          label: 'דלק ותחבורה',       emoji: '⛽' },
  { key: 'health',        label: 'בריאות',            emoji: '💊' },
  { key: 'shopping',      label: 'קניות',             emoji: '👕' },
  { key: 'entertainment', label: 'בידור',             emoji: '🎬' },
  { key: 'education',     label: 'חינוך',             emoji: '📚' },
  { key: 'housing',       label: 'דיור',              emoji: '🏠' },
  { key: 'coffee',        label: 'קפה',               emoji: '☕' },
  { key: 'other',         label: 'בית עסק לא מוכר',   emoji: '💳' },
]

/** Row of public.cards – each user's own, editable list of cards. */
export interface Card {
  id: string
  user_id: string
  name: string
  /** Card name as Apple Wallet reports it; matches Apple Pay payments even after a rename. */
  wallet_name: string | null
  color: string
  position: number
  created_at: string
}

/** Created for a new user who has no cards yet. Names match the iOS app's card values. */
export const DEFAULT_CARDS = [
  { name: 'ישראכארט', color: '#FF6B6B' },
  { name: 'כאל', color: '#60A5FA' },
]

/** Colors handed out to new cards, in order (first one not already used). */
export const CARD_PALETTE = ['#FF6B6B', '#60A5FA', '#F59E0B', '#A78BFA', '#34D399', '#F472B6', '#22D3EE', '#FB923C', '#84CC16', '#E879F9']

export const UNKNOWN_CARD_COLOR = '#9CA3AF'

export function categoryByLabel(label: string) {
  return CATEGORIES.find((c) => c.label === label) ?? CATEGORIES[CATEGORIES.length - 1]
}

export function cardColor(cards: Card[], name: string) {
  return cards.find((c) => c.name === name)?.color ?? UNKNOWN_CARD_COLOR
}

export function nextCardColor(cards: Card[]) {
  return CARD_PALETTE.find((color) => !cards.some((c) => c.color === color)) ?? CARD_PALETTE[cards.length % CARD_PALETTE.length]
}

/** Row of public.transactions */
export interface Transaction {
  id: string
  user_id: string
  amount: number
  merchant: string
  date: string
  category: string
  card: string
  notes: string
  updated_at: string
  deleted_at: string | null
}

/** Row of public.savings_goals (one per user, id = user_id) */
export interface SavingsGoal {
  id: string
  user_id: string
  monthly_income: number
  savings_target_percent: number
  created_at: string
  updated_at: string
}
