import type { Currency, Minor } from './types'

/** Digits after the decimal separator for each currency. */
const FRACTION_DIGITS: Record<Currency, number> = { CNY: 2, USD: 2, JPY: 0 }

const SYMBOLS: Record<Currency, string> = { CNY: '¥', JPY: 'JP¥', USD: 'US$' }

/**
 * Upper bound for a single amount (999,999,999.99 in CNY/USD). It keeps every sum of up to
 * 90,000 amounts below Number.MAX_SAFE_INTEGER, so totals can never lose precision.
 */
export const MAX_AMOUNT: Minor = 99_999_999_999

export type MoneyParseError = 'EMPTY' | 'INVALID' | 'NEGATIVE' | 'PRECISION' | 'TOO_LARGE'
export type MoneyParseResult =
  | { readonly ok: true; readonly value: Minor }
  | { readonly ok: false; readonly error: MoneyParseError }

export type CurrencyTotals = Partial<Record<Currency, Minor>>

export function fractionDigits(currency: Currency): number {
  return FRACTION_DIGITS[currency]
}

export function isValidAmount(value: unknown): value is Minor {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= MAX_AMOUNT
}

/**
 * Turns user input into minor units using digits only, never floating point.
 *
 * Commas are accepted only as well-formed thousands separators. "1,5" is rejected instead of
 * being read as 15 or 1.5, because guessing wrong would silently corrupt an amount.
 */
export function parseMoney(input: string, currency: Currency): MoneyParseResult {
  const text = input
    .normalize('NFKC')
    .replace(/。/g, '.')
    .replace(/\s+/g, '')
    .replace(/^(?:CN|JP|US)?[¥$]/, '')
    .replace(/(?:日元|美元|元|円)$/, '')

  if (text === '') return { ok: false, error: 'EMPTY' }
  if (/^[-−–]/.test(text)) return { ok: false, error: 'NEGATIVE' }

  const match = /^(\d+|\d{1,3}(?:,\d{3})+)?(?:\.(\d*))?$/.exec(text)
  const whole = match?.[1]
  const fraction = match?.[2] ?? ''
  if (!match || (whole === undefined && fraction === '')) return { ok: false, error: 'INVALID' }

  const digits = FRACTION_DIGITS[currency]
  if (fraction.length > digits) return { ok: false, error: 'PRECISION' }

  const minorDigits = ((whole ?? '0').replaceAll(',', '') + fraction.padEnd(digits, '0')).replace(/^0+(?=\d)/, '')
  // Compare by length first: Number() on a very long digit string would already be rounded.
  if (minorDigits.length > String(MAX_AMOUNT).length) return { ok: false, error: 'TOO_LARGE' }
  const value = Number(minorDigits)
  return value > MAX_AMOUNT ? { ok: false, error: 'TOO_LARGE' } : { ok: true, value }
}

export function moneyErrorMessage(error: MoneyParseError, currency: Currency): string {
  switch (error) {
    case 'EMPTY':
      return '请填写金额'
    case 'INVALID':
      return '金额格式不正确，请只输入数字和小数点'
    case 'NEGATIVE':
      return '金额不能是负数'
    case 'PRECISION':
      return FRACTION_DIGITS[currency] === 0 ? '日元金额不能带小数' : '金额最多保留两位小数'
    case 'TOO_LARGE':
      return '金额过大，请检查是否多输了数字'
  }
}

/** Adds amounts and refuses to return a result that lost precision. */
export function sumMoney(amounts: Iterable<Minor>): Minor {
  let total = 0
  for (const amount of amounts) {
    total += amount
    if (!Number.isSafeInteger(total)) throw new RangeError('Monetary sum exceeds the safe integer range')
  }
  return total
}

/** Adds an amount to the bucket of its own currency. Different currencies never mix. */
export function addToTotals(totals: CurrencyTotals, currency: Currency, amount: Minor): void {
  totals[currency] = sumMoney([totals[currency] ?? 0, amount])
}

export interface MoneyParts {
  sign: string
  symbol: string
  integer: string
  /** Includes the separator, e.g. ".50". Empty for currencies without fractions. */
  fraction: string
}

function splitDigits(amount: Minor, currency: Currency): { whole: string; fraction: string } {
  const digits = FRACTION_DIGITS[currency]
  const text = String(Math.abs(amount)).padStart(digits + 1, '0')
  return digits === 0
    ? { whole: text, fraction: '' }
    : { whole: text.slice(0, -digits), fraction: text.slice(-digits) }
}

export function moneyParts(amount: Minor, currency: Currency): MoneyParts {
  const { whole, fraction } = splitDigits(amount, currency)
  return {
    sign: amount < 0 ? '-' : '',
    symbol: SYMBOLS[currency],
    integer: whole.replace(/\B(?=(\d{3})+$)/g, ','),
    fraction: fraction === '' ? '' : `.${fraction}`,
  }
}

export function formatMoney(amount: Minor, currency: Currency): string {
  const { sign, symbol, integer, fraction } = moneyParts(amount, currency)
  return `${sign}${symbol}${integer}${fraction}`
}

/** Plain decimal text for inputs and CSV cells, e.g. "1280.50". Whole amounts drop the zeros when asked. */
export function toDecimalText(amount: Minor, currency: Currency, trimZeros = false): string {
  const { whole, fraction } = splitDigits(amount, currency)
  const sign = amount < 0 ? '-' : ''
  return fraction === '' || (trimZeros && /^0+$/.test(fraction)) ? `${sign}${whole}` : `${sign}${whole}.${fraction}`
}

export function currencySymbol(currency: Currency): string {
  return SYMBOLS[currency]
}
