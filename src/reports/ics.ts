import { addDays } from '@/domain/dates'
import type { ItemView } from '@/domain/selectors'
import type { LocalDate } from '@/domain/types'

/**
 * Calendar export of open balance deadlines (RFC 5545).
 *
 * Events are snapshots with stable identifiers: importing a newer file lets calendars update the
 * same event instead of adding another one. Titles say nothing about what is due or how much.
 */

const TITLE = '手账待办提醒'
const DESCRIPTION = '请打开蕾丝手账查看。此日程是导出时的快照，付款或改期后请重新导出或手动删除。'

/** Records whose balance still has an active deadline. */
export function hasActiveDeadline(view: ItemView): boolean {
  return ['NORMAL', 'UPCOMING', 'TODAY', 'OVERDUE', 'VERIFY'].includes(view.urgency.level)
}

export function buildDeadlineCalendar(views: ItemView[], now: Date): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Lacefolio//Deadlines//ZH',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...views.filter(hasActiveDeadline).flatMap((view) => buildEvent(view, now)),
    'END:VCALENDAR',
  ]
  return lines.map(foldLine).join('\r\n') + '\r\n'
}

function buildEvent({ item }: ItemView, now: Date): string[] {
  const deadline = item.deadline as LocalDate
  return [
    'BEGIN:VEVENT',
    `UID:balance-${item.id}@lacefolio`,
    `SEQUENCE:${item.revision}`,
    `DTSTAMP:${utcStamp(now)}`,
    `LAST-MODIFIED:${utcStamp(new Date(item.updatedAt))}`,
    // An all-day event ends on the following day (exclusive).
    `DTSTART;VALUE=DATE:${compactDate(deadline)}`,
    `DTEND;VALUE=DATE:${compactDate(addDays(deadline, 1))}`,
    `SUMMARY:${escapeText(TITLE)}`,
    `DESCRIPTION:${escapeText(DESCRIPTION)}`,
    'CLASS:PRIVATE',
    'TRANSP:TRANSPARENT',
    // 09:00 on the day before and on the day itself, relative to midnight of the event.
    ...buildAlarm('-PT15H'),
    ...buildAlarm('PT9H'),
    'END:VEVENT',
  ]
}

function buildAlarm(trigger: string): string[] {
  return ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escapeText(TITLE)}`, `TRIGGER:${trigger}`, 'END:VALARM']
}

function compactDate(date: LocalDate): string {
  return date.replaceAll('-', '')
}

function utcStamp(instant: Date): string {
  return `${instant.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`
}

function escapeText(text: string): string {
  return text.replace(/([\\;,])/g, '\\$1').replaceAll('\n', '\\n')
}

/** Lines may hold at most 75 bytes; continuations start with a space. Characters are never split. */
function foldLine(line: string): string {
  const encoder = new TextEncoder()
  const folded: string[] = []
  let current = ''
  let size = 0
  for (const character of line) {
    const bytes = encoder.encode(character).length
    if (size + bytes > 75) {
      folded.push(current)
      current = ' '
      size = 1
    }
    current += character
    size += bytes
  }
  return [...folded, current].join('\r\n')
}
