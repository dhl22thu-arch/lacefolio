import { isValidLocalDate, isValidTimeZone } from './dates'
import { assertRule, DomainError } from './errors'
import { computeFinance, type ItemFinance } from './finance'
import { toShopUrl } from './links'
import { isValidAmount, sumMoney } from './money'
import {
  CURRENCIES,
  FEE_KINDS,
  FEE_MODES,
  LIFECYCLES,
  RESTOCK_STATUSES,
  sameTarget,
  SALE_TYPES,
  type Currency,
  type Item,
  type LedgerEntry,
  type LocalDate,
  type Minor,
} from './types'

export const LIMITS = {
  name: 200,
  shortText: 100,
  tag: 30,
  tags: 30,
  url: 2000,
  notes: 5000,
  entryNote: 500,
  photos: 20,
  fees: 20,
  entries: 2000,
} as const

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/

export function isValidId(value: unknown): value is string {
  return typeof value === 'string' && ID_PATTERN.test(value)
}

/** Fields that were added after version 1.0.0. Records and backups from before do not have them. */
export const SHOP_DEFAULTS: Pick<Item, 'shopName' | 'shopUrl' | 'restockStatus'> = {
  shopName: null,
  shopUrl: null,
  restockStatus: 'UNKNOWN',
}

export function createEmptyItem(input: {
  id: string
  currency: Currency
  timeZone: string
  now: string
}): Item {
  return {
    id: input.id,
    lifecycle: 'WISHLIST',
    hasPaymentPlan: false,
    name: '',
    brand: '',
    style: '',
    color: '',
    size: '',
    tags: [],
    photoIds: [],
    currency: input.currency,
    price: null,
    deposit: null,
    fees: [],
    ledger: [],
    deadline: null,
    timeZone: input.timeZone,
    referencePrice: null,
    release: { saleType: null, releaseDate: null },
    channel: '',
    url: '',
    ...SHOP_DEFAULTS,
    notes: '',
    receivedDate: null,
    cancelledDate: null,
    createdAt: input.now,
    updatedAt: input.now,
    revision: 0,
    createdRevision: 0,
  }
}

// ---------------------------------------------------------------------------
// Invariants. The save path and the restore path run exactly the same checks.

export function assertItemInvariants(item: Item): void {
  assertRule(isValidId(item.id), 'INVALID_ID')
  assertRule((LIFECYCLES as readonly string[]).includes(item.lifecycle), 'INVALID_LIFECYCLE')
  assertRule((CURRENCIES as readonly string[]).includes(item.currency), 'INVALID_CURRENCY')

  // A wish never has a plan; planned and cancelled orders always come from one.
  if (item.lifecycle === 'WISHLIST') assertRule(!item.hasPaymentPlan, 'INVALID_LIFECYCLE')
  if (item.lifecycle === 'PLANNED' || item.lifecycle === 'CANCELLED') {
    assertRule(item.hasPaymentPlan, 'INVALID_LIFECYCLE')
  }
  assertRule(item.hasPaymentPlan || item.ledger.length === 0, 'PLAN_HAS_ENTRIES')

  assertRule(item.name.trim() !== '', 'NAME_REQUIRED')
  assertRule(item.name.length <= LIMITS.name, 'TEXT_TOO_LONG')
  for (const text of [item.brand, item.style, item.color, item.size, item.channel, item.shopName ?? '']) {
    assertRule(text.length <= LIMITS.shortText, 'TEXT_TOO_LONG')
  }
  assertRule(item.url.length <= LIMITS.url && item.notes.length <= LIMITS.notes, 'TEXT_TOO_LONG')
  assertRule(item.tags.length <= LIMITS.tags, 'TOO_MANY_TAGS')
  assertRule(
    item.tags.every((tag) => tag.length <= LIMITS.tag),
    'TEXT_TOO_LONG',
  )
  assertRule(item.photoIds.length <= LIMITS.photos, 'TOO_MANY_PHOTOS')
  assertRule(item.photoIds.every(isValidId) && isUnique(item.photoIds), 'INVALID_ID')

  assertOptionalAmount(item.price)
  assertOptionalAmount(item.deposit)
  assertOptionalAmount(item.referencePrice)
  if (item.price !== null && item.deposit !== null) {
    assertRule(item.deposit <= item.price, 'DEPOSIT_EXCEEDS_PRICE')
  }
  assertFees(item)

  for (const date of [item.deadline, item.release.releaseDate, item.receivedDate, item.cancelledDate]) {
    assertRule(date === null || isValidLocalDate(date), 'INVALID_DATE')
  }
  assertRule(isValidTimeZone(item.timeZone), 'INVALID_TIME_ZONE')
  const { saleType } = item.release
  assertRule(saleType === null || (SALE_TYPES as readonly string[]).includes(saleType), 'INVALID_RELEASE')
  if (item.shopUrl !== null) {
    assertRule(item.shopUrl.length <= LIMITS.url && toShopUrl(item.shopUrl) !== null, 'INVALID_SHOP_URL')
  }
  assertRule((RESTOCK_STATUSES as readonly string[]).includes(item.restockStatus), 'INVALID_RESTOCK')

  assertLedger(item)
}

function assertOptionalAmount(amount: Minor | null): void {
  assertRule(amount === null || isValidAmount(amount), 'INVALID_AMOUNT')
}

function isUnique(values: string[]): boolean {
  return new Set(values).size === values.length
}

function assertFees(item: Item): void {
  assertRule(item.fees.length <= LIMITS.fees, 'TOO_MANY_FEES')
  assertRule(isUnique(item.fees.map((fee) => fee.id)), 'DUPLICATE_FEE')
  for (const fee of item.fees) {
    assertRule(isValidId(fee.id), 'INVALID_ID')
    assertRule((FEE_KINDS as readonly string[]).includes(fee.kind), 'INVALID_FEE')
    assertRule((FEE_MODES as readonly string[]).includes(fee.mode), 'INVALID_FEE')
    assertRule(fee.label.length <= LIMITS.shortText, 'TEXT_TOO_LONG')
    assertOptionalAmount(fee.amount)
  }
}

function assertLedger(item: Item): void {
  assertRule(item.ledger.length <= LIMITS.entries, 'TOO_MANY_ENTRIES')
  assertRule(isUnique(item.ledger.map((entry) => entry.id)), 'DUPLICATE_ENTRY')
  const byId = new Map(item.ledger.map((entry) => [entry.id, entry]))

  for (const entry of item.ledger) {
    assertRule(isValidId(entry.id) && isValidId(entry.operationId), 'INVALID_ID')
    assertRule(isValidAmount(entry.amount), 'INVALID_AMOUNT')
    assertRule(entry.amount > 0, 'AMOUNT_NOT_POSITIVE')
    assertRule(isValidLocalDate(entry.date), 'INVALID_DATE')
    assertRule(entry.note.length <= LIMITS.entryNote, 'TEXT_TOO_LONG')
    assertEntryTarget(item, entry)
    if (entry.type === 'REFUND') assertRefund(entry, byId)
    else assertRule(entry.originalPaymentId === null, 'REFUND_WITHOUT_PAYMENT')
    if (entry.replacesId !== null) {
      const replaced = byId.get(entry.replacesId)
      assertRule(replaced !== undefined && replaced.voidedAt !== null, 'ENTRY_NOT_FOUND')
    }
  }

  for (const payment of item.ledger) {
    if (payment.type !== 'PAYMENT') continue
    const refunds = item.ledger.filter(
      (entry) => entry.type === 'REFUND' && entry.originalPaymentId === payment.id && entry.voidedAt === null,
    )
    assertRule(sumMoney(refunds.map((entry) => entry.amount)) <= payment.amount, 'REFUND_EXCEEDS_PAYMENT')
  }
}

function assertEntryTarget(item: Item, entry: LedgerEntry): void {
  const { target } = entry
  if (target.kind !== 'FEE') return
  const fee = item.fees.find((candidate) => candidate.id === target.feeId)
  if (!fee) throw new DomainError('UNKNOWN_TARGET')
  // Voided history may refer to a fee whose mode changed later; live money may not.
  assertRule(entry.voidedAt !== null || fee.mode === 'SEPARATE', 'FEE_NOT_SEPARATE')
}

function assertRefund(entry: LedgerEntry, byId: Map<string, LedgerEntry>): void {
  const payment = entry.originalPaymentId === null ? undefined : byId.get(entry.originalPaymentId)
  if (!payment || payment.type !== 'PAYMENT') throw new DomainError('REFUND_WITHOUT_PAYMENT')
  assertRule(sameTarget(payment.target, entry.target), 'REFUND_WITHOUT_PAYMENT')
  assertRule(entry.voidedAt !== null || payment.voidedAt === null, 'REFUND_WITHOUT_PAYMENT')
}

// ---------------------------------------------------------------------------
// Editing

/** Blocks edits that would reinterpret or orphan recorded money. */
export function assertEditAllowed(before: Item, after: Item): void {
  assertRule(before.currency === after.currency || before.ledger.length === 0, 'CURRENCY_LOCKED')
  assertRule(after.hasPaymentPlan || before.ledger.length === 0, 'PLAN_HAS_ENTRIES')
  for (const fee of before.fees) {
    const entries = feeEntries(before, fee.id)
    if (entries.length === 0) continue
    const updated = after.fees.find((candidate) => candidate.id === fee.id)
    if (!updated) throw new DomainError('FEE_HAS_ENTRIES')
    const hasLiveMoney = entries.some((entry) => entry.voidedAt === null)
    assertRule(updated.mode === 'SEPARATE' || !hasLiveMoney, 'FEE_MODE_LOCKED')
  }
}

export function feeEntries(item: Item, feeId: string): LedgerEntry[] {
  return item.ledger.filter((entry) => entry.target.kind === 'FEE' && entry.target.feeId === feeId)
}

export type ImpactKey = 'planTotal' | 'contractBalance' | 'balanceOpen' | 'outstanding' | 'excess' | 'netPaid'

export interface ImpactRow {
  key: ImpactKey
  before: Minor | null
  after: Minor | null
}

function impactValues(finance: ItemFinance): Record<ImpactKey, Minor | null> {
  return {
    planTotal: finance.planTotal,
    contractBalance: finance.contractBalance,
    balanceOpen: finance.balance.open,
    outstanding: finance.outstanding,
    excess: finance.excessKnown,
    netPaid: finance.netPaid,
  }
}

/** The headline amounts a change would alter, for confirmation screens. */
export function financeImpact(before: Item, after: Item): ImpactRow[] {
  const from = impactValues(computeFinance(before))
  const to = impactValues(computeFinance(after))
  return (Object.keys(from) as ImpactKey[])
    .filter((key) => from[key] !== to[key])
    .map((key) => ({ key, before: from[key], after: to[key] }))
}

// ---------------------------------------------------------------------------
// Lifecycle. Every transition keeps the same id, photos and history.

/** The user confirmed that the dress arrived. Outstanding money stays payable. */
export function confirmReceipt(item: Item, receivedDate: LocalDate): Item {
  if (item.lifecycle === 'OWNED') return item
  assertRule(item.lifecycle === 'PLANNED', 'WRONG_LIFECYCLE')
  assertRule(isValidLocalDate(receivedDate), 'INVALID_DATE')
  return { ...item, lifecycle: 'OWNED', receivedDate }
}

/** Already bought elsewhere: move a wish into the wardrobe without creating a payment plan. */
export function moveWishToWardrobe(item: Item, receivedDate: LocalDate | null): Item {
  if (item.lifecycle === 'OWNED') return item
  assertRule(item.lifecycle === 'WISHLIST', 'WRONG_LIFECYCLE')
  return { ...item, lifecycle: 'OWNED', hasPaymentPlan: false, receivedDate }
}

/** Takes an item back out of the wardrobe after a mistaken confirmation. */
export function undoReceipt(item: Item): Item {
  assertRule(item.lifecycle === 'OWNED', 'WRONG_LIFECYCLE')
  return { ...item, lifecycle: item.hasPaymentPlan ? 'PLANNED' : 'WISHLIST', receivedDate: null }
}

/** Stops collection and reminders. Recorded payments stay; nothing is assumed to be refunded. */
export function cancelOrder(item: Item, cancelledDate: LocalDate): Item {
  if (item.lifecycle === 'CANCELLED') return item
  assertRule(item.hasPaymentPlan && item.lifecycle !== 'WISHLIST', 'WRONG_LIFECYCLE')
  return { ...item, lifecycle: 'CANCELLED', cancelledDate }
}

export function restoreOrder(item: Item): Item {
  assertRule(item.lifecycle === 'CANCELLED', 'WRONG_LIFECYCLE')
  return { ...item, lifecycle: item.receivedDate === null ? 'PLANNED' : 'OWNED', cancelledDate: null }
}
