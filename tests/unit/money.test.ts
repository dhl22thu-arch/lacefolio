import { describe, expect, it } from 'vitest'
import {
  addToTotals,
  formatMoney,
  MAX_AMOUNT,
  moneyParts,
  parseMoney,
  sumMoney,
  toDecimalText,
  type CurrencyTotals,
} from '@/domain/money'
import type { Currency } from '@/domain/types'

function value(text: string, currency: Currency = 'CNY'): number {
  const result = parseMoney(text, currency)
  if (!result.ok) throw new Error(`${text}: ${result.error}`)
  return result.value
}

function error(text: string, currency: Currency = 'CNY'): string {
  const result = parseMoney(text, currency)
  return result.ok ? `parsed ${result.value}` : result.error
}

describe('parseMoney', () => {
  it('converts decimal text to integer minor units without floating point', () => {
    expect(value('1000')).toBe(100_000)
    expect(value('0.30') - value('0.10')).toBe(20)
    // 1.1 * 100 and 4.35 * 100 are the classic floating point traps.
    expect(value('1.1')).toBe(110)
    expect(value('4.35')).toBe(435)
    expect(value('1.15')).toBe(115)
    expect(value('.5')).toBe(50)
    expect(value('12.')).toBe(1200)
    expect(value('0')).toBe(0)
    expect(value('000123.40')).toBe(12_340)
  })

  it('accepts full-width input, currency signs and well-formed thousands separators', () => {
    expect(value('１２８０．５０')).toBe(128_050)
    expect(value('￥1,280.00')).toBe(128_000)
    expect(value('1，280')).toBe(128_000)
    expect(value('1280。5')).toBe(128_050)
    expect(value('JP¥12,800', 'JPY')).toBe(12_800)
    expect(value('US$99.99', 'USD')).toBe(9_999)
    expect(value(' 128 元 ')).toBe(12_800)
  })

  it('stores yen as whole numbers and rejects fractional yen', () => {
    expect(value('12800', 'JPY')).toBe(12_800)
    expect(error('128.5', 'JPY')).toBe('PRECISION')
    expect(error('128.0', 'JPY')).toBe('PRECISION')
  })

  it('rejects negatives, excess precision, nonsense and unsafe values', () => {
    expect(error('')).toBe('EMPTY')
    expect(error('   ')).toBe('EMPTY')
    expect(error('-1')).toBe('NEGATIVE')
    expect(error('−0.01')).toBe('NEGATIVE')
    expect(error('1.234')).toBe('PRECISION')
    expect(error('1,5')).toBe('INVALID')
    expect(error('12,34')).toBe('INVALID')
    expect(error('1.2.3')).toBe('INVALID')
    expect(error('1e5')).toBe('INVALID')
    expect(error('abc')).toBe('INVALID')
    expect(error('.')).toBe('INVALID')
    expect(error('Infinity')).toBe('INVALID')
    expect(error('9007199254740993')).toBe('TOO_LARGE')
    expect(error('1000000000')).toBe('TOO_LARGE')
    expect(error('9'.repeat(400))).toBe('TOO_LARGE')
    expect(value('999999999.99')).toBe(MAX_AMOUNT)
  })
})

describe('formatting', () => {
  it('keeps currencies recognisable and never abbreviates', () => {
    expect(formatMoney(128_050, 'CNY')).toBe('¥1,280.50')
    expect(formatMoney(12_800, 'JPY')).toBe('JP¥12,800')
    expect(formatMoney(9_999, 'USD')).toBe('US$99.99')
    expect(formatMoney(5, 'CNY')).toBe('¥0.05')
    expect(formatMoney(0, 'JPY')).toBe('JP¥0')
    expect(formatMoney(-2_000, 'CNY')).toBe('-¥20.00')
    expect(formatMoney(MAX_AMOUNT, 'CNY')).toBe('¥999,999,999.99')
  })

  it('splits an amount into parts for display', () => {
    expect(moneyParts(123_456_789, 'CNY')).toEqual({ sign: '', symbol: '¥', integer: '1,234,567', fraction: '.89' })
  })

  it('round-trips through plain text', () => {
    for (const amount of [0, 1, 10, 99, 100, 128_050, MAX_AMOUNT]) {
      expect(value(toDecimalText(amount, 'CNY'))).toBe(amount)
      expect(value(toDecimalText(amount, 'CNY', true))).toBe(amount)
      expect(value(toDecimalText(amount, 'JPY'), 'JPY')).toBe(amount)
    }
    expect(toDecimalText(128_000, 'CNY', true)).toBe('1280')
    expect(toDecimalText(128_050, 'CNY', true)).toBe('1280.50')
  })
})

describe('totals', () => {
  it('keeps currencies apart', () => {
    const totals: CurrencyTotals = {}
    addToTotals(totals, 'CNY', 100)
    addToTotals(totals, 'JPY', 100)
    addToTotals(totals, 'CNY', 50)
    expect(totals).toEqual({ CNY: 150, JPY: 100 })
  })

  it('refuses to return a sum that lost precision', () => {
    expect(() => sumMoney([Number.MAX_SAFE_INTEGER, 1])).toThrow(RangeError)
  })
})
