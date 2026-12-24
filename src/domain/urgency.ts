import { daysBetween, localDateInZone } from './dates'
import type { ItemFinance } from './finance'
import type { Item, LocalDate } from './types'

/**
 * Deadline urgency of the balance. Independent of lifecycle and payment stage:
 * only an unsettled balance can be urgent, whatever else is still unpaid.
 */
export type UrgencyLevel =
  /** Nothing is collected: wish, cancelled order or no payment plan. */
  | 'INACTIVE'
  /** The balance is settled or was never required, so reminders stop. */
  | 'CLEAR'
  | 'UNSCHEDULED'
  /** More than seven days left. */
  | 'NORMAL'
  /** Seven days to one day left. */
  | 'UPCOMING'
  | 'TODAY'
  | 'OVERDUE'
  /** The date has passed but the amount is unknown, so it cannot be called overdue. */
  | 'VERIFY'

export interface Urgency {
  level: UrgencyLevel
  /** Calendar days until the deadline in the seller's time zone; negative once it has passed. */
  daysLeft: number | null
  /** The current date in the seller's time zone. */
  today: LocalDate
  /** Worth highlighting: 7, 3 or 1 days left, today, or overdue. */
  highlight: boolean
}

const MILESTONES = new Set([7, 3, 1, 0])

export function computeUrgency(item: Item, finance: ItemFinance, now: Date): Urgency {
  const today = localDateInZone(now, item.timeZone)
  const quiet = (level: UrgencyLevel): Urgency => ({ level, daysLeft: null, today, highlight: false })

  if (!finance.collectible) return quiet('INACTIVE')
  if (finance.balance.open === 0) return quiet('CLEAR')
  if (item.deadline === null) return quiet('UNSCHEDULED')

  const daysLeft = daysBetween(today, item.deadline)
  if (daysLeft < 0) {
    const level = finance.balance.open === null ? 'VERIFY' : 'OVERDUE'
    return { level, daysLeft, today, highlight: true }
  }
  const level = daysLeft === 0 ? 'TODAY' : daysLeft <= 7 ? 'UPCOMING' : 'NORMAL'
  return { level, daysLeft, today, highlight: MILESTONES.has(daysLeft) }
}
