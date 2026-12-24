import { describe, expect, it } from 'vitest'
import {
  addDays,
  daysBetween,
  fileStamp,
  formatDate,
  formatShortDate,
  formatTimestamp,
  fromDayNumber,
  isValidLocalDate,
  isValidTimeZone,
  localDateInZone,
  timeZoneLabel,
  toDayNumber,
  weekdayLabel,
} from '@/domain/dates'

describe('calendar dates', () => {
  it('validates real calendar days, including leap days', () => {
    expect(isValidLocalDate('2028-02-29')).toBe(true)
    expect(isValidLocalDate('2000-02-29')).toBe(true)
    expect(isValidLocalDate('2026-02-29')).toBe(false)
    expect(isValidLocalDate('2100-02-29')).toBe(false)
    expect(isValidLocalDate('2026-04-31')).toBe(false)
    expect(isValidLocalDate('2026-13-01')).toBe(false)
    expect(isValidLocalDate('2026-1-1')).toBe(false)
    expect(isValidLocalDate('')).toBe(false)
    expect(isValidLocalDate(null)).toBe(false)
  })

  it('round-trips every day across leap years and centuries', () => {
    expect(toDayNumber('1970-01-01')).toBe(0)
    for (let day = toDayNumber('1999-12-01'); day <= toDayNumber('2101-03-05'); day += 1) {
      const date = fromDayNumber(day)
      if (toDayNumber(date) !== day || !isValidLocalDate(date)) throw new Error(`Broken day: ${date}`)
    }
  })

  it('counts calendar days across month, year and leap boundaries', () => {
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1)
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2)
    expect(daysBetween('2027-02-28', '2027-03-01')).toBe(1)
    expect(daysBetween('2026-12-24', '2026-12-23')).toBe(-1)
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
  })

  it('names weekdays correctly', () => {
    expect(weekdayLabel('1970-01-01')).toBe('周四')
    expect(weekdayLabel('2026-12-23')).toBe('周三')
    expect(weekdayLabel('1969-12-28')).toBe('周日')
  })
})

describe('time zones', () => {
  it('finds the local date in the requested zone', () => {
    const instant = new Date('2026-12-23T15:30:00Z')
    expect(localDateInZone(instant, 'Asia/Tokyo')).toBe('2026-12-24')
    expect(localDateInZone(instant, 'Asia/Shanghai')).toBe('2026-12-23')
    expect(localDateInZone(instant, 'America/Los_Angeles')).toBe('2026-12-23')
    expect(localDateInZone(new Date('2026-12-23T05:00:00Z'), 'America/Los_Angeles')).toBe('2026-12-22')
  })

  it('changes date exactly at local midnight', () => {
    expect(localDateInZone(new Date('2026-12-23T15:59:59.999Z'), 'Asia/Shanghai')).toBe('2026-12-23')
    expect(localDateInZone(new Date('2026-12-23T16:00:00.000Z'), 'Asia/Shanghai')).toBe('2026-12-24')
  })

  it('recognises IANA names only', () => {
    expect(isValidTimeZone('Asia/Shanghai')).toBe(true)
    expect(isValidTimeZone('UTC')).toBe(true)
    expect(isValidTimeZone('Mars/Olympus')).toBe(false)
    expect(isValidTimeZone('+08:00')).toBe(false)
    expect(isValidTimeZone('')).toBe(false)
    expect(isValidTimeZone(8)).toBe(false)
  })
})

describe('Chinese date labels', () => {
  it('formats dates, times and file stamps', () => {
    expect(formatDate('2026-12-06')).toBe('2026年12月6日')
    expect(formatShortDate('2026-12-26', '2026-12-23')).toBe('12月26日')
    expect(formatShortDate('2027-01-02', '2026-12-23')).toBe('2027年1月2日')
    expect(formatTimestamp('2026-12-23T12:30:00Z', 'Asia/Shanghai')).toBe('2026年12月23日 20:30')
    expect(formatTimestamp('2026-12-23T16:05:00Z', 'Asia/Shanghai')).toBe('2026年12月24日 00:05')
    expect(formatTimestamp('not a date')).toBe('时间未知')
    expect(fileStamp(new Date('2026-12-23T12:30:00Z'), 'Asia/Shanghai')).toBe('2026-12-23_2030')
    expect(timeZoneLabel('Asia/Tokyo')).toContain('日本')
  })
})
