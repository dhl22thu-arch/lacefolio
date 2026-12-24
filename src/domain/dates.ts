import type { LocalDate } from './types'

/**
 * Calendar arithmetic on plain dates. Day differences come from day numbers, never from
 * dividing elapsed milliseconds, so daylight-saving changes cannot shift a deadline.
 */

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const

interface DateParts {
  year: number
  month: number
  day: number
}

function splitDate(date: LocalDate): DateParts | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!match) return null
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) }
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28
  return [4, 6, 9, 11].includes(month) ? 30 : 31
}

export function isValidLocalDate(value: unknown): value is LocalDate {
  if (typeof value !== 'string') return false
  const parts = splitDate(value)
  if (!parts) return false
  const { year, month, day } = parts
  return year >= 1900 && year <= 2999 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month)
}

function requireParts(date: LocalDate): DateParts {
  const parts = splitDate(date)
  if (!parts) throw new RangeError(`Invalid local date: ${date}`)
  return parts
}

/** Days since 1970-01-01 in the proleptic Gregorian calendar (integer arithmetic only). */
export function toDayNumber(date: LocalDate): number {
  const { year, month, day } = requireParts(date)
  // Counting years from March puts the leap day at the end of the year.
  const shiftedYear = month <= 2 ? year - 1 : year
  const era = Math.floor(shiftedYear / 400)
  const yearOfEra = shiftedYear - era * 400
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear
  return era * 146097 + dayOfEra - 719468
}

export function fromDayNumber(dayNumber: number): LocalDate {
  const shifted = dayNumber + 719468
  const era = Math.floor(shifted / 146097)
  const dayOfEra = shifted - era * 146097
  const yearOfEra = Math.floor(
    (dayOfEra - Math.floor(dayOfEra / 1460) + Math.floor(dayOfEra / 36524) - Math.floor(dayOfEra / 146096)) / 365,
  )
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100))
  const monthIndex = Math.floor((5 * dayOfYear + 2) / 153)
  const day = dayOfYear - Math.floor((153 * monthIndex + 2) / 5) + 1
  const month = monthIndex < 10 ? monthIndex + 3 : monthIndex - 9
  const year = yearOfEra + era * 400 + (month <= 2 ? 1 : 0)
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** Whole calendar days from `from` to `to`; negative when `to` is earlier. */
export function daysBetween(from: LocalDate, to: LocalDate): number {
  return toDayNumber(to) - toDayNumber(from)
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return fromDayNumber(toDayNumber(date) + days)
}

/** "YYYY-MM", used to group deadlines by month. */
export function monthOf(date: LocalDate): string {
  return date.slice(0, 7)
}

export function weekdayLabel(date: LocalDate): string {
  // 1970-01-01 was a Thursday.
  return WEEKDAYS[(((toDayNumber(date) + 4) % 7) + 7) % 7] as string
}

// ---------------------------------------------------------------------------
// Time zones

const dateFormatters = new Map<string, Intl.DateTimeFormat>()

function dateFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = dateFormatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US-u-ca-gregory-nu-latn', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    dateFormatters.set(timeZone, formatter)
  }
  return formatter
}

function zonedParts(instant: Date, timeZone: string): Record<string, string> {
  const parts: Record<string, string> = {}
  for (const part of dateFormatter(timeZone).formatToParts(instant)) parts[part.type] = part.value
  return parts
}

/** The calendar date it currently is in the given time zone. */
export function localDateInZone(instant: Date, timeZone: string): LocalDate {
  const { year, month, day } = zonedParts(instant, timeZone)
  return `${(year ?? '').padStart(4, '0')}-${month}-${day}`
}

export function isValidTimeZone(value: unknown): value is string {
  // Names only: engines disagree on whether bare offsets such as "+08:00" are valid.
  if (typeof value !== 'string' || !/^[A-Za-z][A-Za-z0-9_+\-/]{0,63}$/.test(value)) return false
  try {
    dateFormatter(value)
    return true
  } catch {
    return false
  }
}

export function deviceTimeZone(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return isValidTimeZone(zone) ? zone : 'Asia/Shanghai'
}

/** Chinese name of a time zone, e.g. "日本标准时间". */
export function timeZoneLabel(timeZone: string, instant = new Date()): string {
  try {
    const name = new Intl.DateTimeFormat('zh-CN', { timeZone, timeZoneName: 'long' })
      .formatToParts(instant)
      .find((part) => part.type === 'timeZoneName')?.value
    return name ?? timeZone
  } catch {
    return timeZone
  }
}

// ---------------------------------------------------------------------------
// Chinese display formats

/** "2026年12月26日" */
export function formatDate(date: LocalDate): string {
  const { year, month, day } = requireParts(date)
  return `${year}年${month}月${day}日`
}

/** "12月26日", with the year only when it differs from the reference date. */
export function formatShortDate(date: LocalDate, reference: LocalDate): string {
  const { year, month, day } = requireParts(date)
  return year === requireParts(reference).year ? `${month}月${day}日` : `${year}年${month}月${day}日`
}

/** "2026年12月23日 20:30" in the given time zone. */
export function formatTimestamp(timestamp: string, timeZone = deviceTimeZone()): string {
  const instant = new Date(timestamp)
  if (Number.isNaN(instant.getTime())) return '时间未知'
  const { hour, minute } = zonedParts(instant, timeZone)
  return `${formatDate(localDateInZone(instant, timeZone))} ${hour}:${minute}`
}

/** "2026-12-23_2030" in the given time zone, for file names. */
export function fileStamp(instant: Date, timeZone = deviceTimeZone()): string {
  const { hour, minute } = zonedParts(instant, timeZone)
  return `${localDateInZone(instant, timeZone)}_${hour}${minute}`
}
