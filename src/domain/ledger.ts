import { isValidLocalDate } from './dates'
import { assertRule, DomainError } from './errors'
import { computeFinance, findLine, isCollectible } from './finance'
import { isValidAmount, sumMoney } from './money'
import {
  sameTarget,
  type Item,
  type LedgerEntry,
  type LocalDate,
  type Minor,
  type PaymentTarget,
  type Timestamp,
} from './types'

/**
 * Pure transitions on an item's payment history. Each function returns a new item and never
 * edits history: mistakes are voided or replaced, and the original entry stays visible.
 *
 * Every transition is keyed by an `operationId`. Applying the same operation again returns the
 * item unchanged, which makes double taps and retries harmless.
 */

export interface OperationContext {
  operationId: string
  /** Current instant, stored as the creation or void time. */
  now: Timestamp
  /** Current date on the user's device; money cannot move in the future. */
  today: LocalDate
  createId: () => string
}

export interface EntryInput {
  amount: Minor
  date: LocalDate
  note: string
}

export function isValidEntry(entry: LedgerEntry): boolean {
  return entry.voidedAt === null
}

export function wasApplied(item: Item, operationId: string): boolean {
  return item.ledger.some((entry) => entry.operationId === operationId)
}

function requireEntry(item: Item, entryId: string): LedgerEntry {
  const entry = item.ledger.find((candidate) => candidate.id === entryId)
  if (!entry) throw new DomainError('ENTRY_NOT_FOUND')
  return entry
}

/** Valid refunds recorded against a payment. */
export function refundsOf(item: Item, paymentId: string): LedgerEntry[] {
  return item.ledger.filter(
    (entry) => isValidEntry(entry) && entry.type === 'REFUND' && entry.originalPaymentId === paymentId,
  )
}

/** How much of a payment can still be refunded. */
export function refundableAmount(item: Item, paymentId: string): Minor {
  const payment = item.ledger.find((entry) => entry.id === paymentId)
  if (!payment || payment.type !== 'PAYMENT' || !isValidEntry(payment)) return 0
  return payment.amount - sumMoney(refundsOf(item, paymentId).map((entry) => entry.amount))
}

function assertPayable(item: Item, target: PaymentTarget): void {
  if (target.kind !== 'FEE') return
  const fee = item.fees.find((candidate) => candidate.id === target.feeId)
  if (!fee) throw new DomainError('UNKNOWN_TARGET')
  assertRule(fee.mode === 'SEPARATE', 'FEE_NOT_SEPARATE')
}

function assertInput(input: EntryInput, today: LocalDate): void {
  assertRule(isValidAmount(input.amount), 'INVALID_AMOUNT')
  assertRule(input.amount > 0, 'AMOUNT_NOT_POSITIVE')
  assertRule(isValidLocalDate(input.date), 'INVALID_DATE')
  assertRule(input.date <= today, 'FUTURE_DATE')
}

function createEntry(
  context: OperationContext,
  input: EntryInput,
  rest: Pick<LedgerEntry, 'type' | 'target'> & Partial<LedgerEntry>,
): LedgerEntry {
  return {
    id: context.createId(),
    operationId: context.operationId,
    amount: input.amount,
    date: input.date,
    note: input.note.trim(),
    originalPaymentId: null,
    replacesId: null,
    reallocation: false,
    createdAt: context.now,
    voidedAt: null,
    ...rest,
  }
}

// ---------------------------------------------------------------------------
// Payments and refunds

export function recordPayment(
  item: Item,
  input: EntryInput & { target: PaymentTarget },
  context: OperationContext,
): Item {
  if (wasApplied(item, context.operationId)) return item
  assertRule(isCollectible(item), 'NOT_COLLECTIBLE')
  assertPayable(item, input.target)
  assertInput(input, context.today)
  const entry = createEntry(context, input, { type: 'PAYMENT', target: input.target })
  return { ...item, ledger: [...item.ledger, entry] }
}

/**
 * What a refund means for the order.
 * REOPEN: the same amount is owed again.
 * REDUCE: the seller lowered the price, so the obligation shrinks by the refunded amount.
 * CANCEL: the order is off; whatever was not refunded stays in the spending history.
 */
export type RefundOutcome = 'REOPEN' | 'REDUCE' | 'CANCEL'

export function recordRefund(
  item: Item,
  input: EntryInput & { originalPaymentId: string; outcome: RefundOutcome },
  context: OperationContext,
): Item {
  if (wasApplied(item, context.operationId)) return item
  assertInput(input, context.today)
  const payment = item.ledger.find((entry) => entry.id === input.originalPaymentId)
  if (!payment || payment.type !== 'PAYMENT' || !isValidEntry(payment)) {
    throw new DomainError('REFUND_WITHOUT_PAYMENT')
  }
  assertRule(input.date >= payment.date, 'REFUND_BEFORE_PAYMENT')
  assertRule(input.amount <= refundableAmount(item, payment.id), 'REFUND_EXCEEDS_PAYMENT')

  const entry = createEntry(context, input, {
    type: 'REFUND',
    target: payment.target,
    originalPaymentId: payment.id,
  })
  const refunded: Item = { ...item, ledger: [...item.ledger, entry] }

  // Refunds on an already cancelled order are plain bookkeeping: there is no obligation to adjust.
  if (!isCollectible(item) || input.outcome === 'REOPEN') return refunded
  if (input.outcome === 'CANCEL') {
    return { ...refunded, lifecycle: 'CANCELLED', cancelledDate: context.today }
  }
  return reduceObligation(refunded, payment.target, input.amount)
}

/** Lowers the contractual amount behind a target by exactly the refunded amount. */
function reduceObligation(item: Item, target: PaymentTarget, amount: Minor): Item {
  if (target.kind === 'FEE') {
    return {
      ...item,
      fees: item.fees.map((fee) => {
        if (fee.id !== target.feeId) return fee
        if (fee.amount === null) throw new DomainError('PRICE_UNKNOWN')
        assertRule(fee.amount >= amount, 'REDUCTION_TOO_LARGE')
        return { ...fee, amount: fee.amount - amount }
      }),
    }
  }

  if (item.price === null) throw new DomainError('PRICE_UNKNOWN')
  const price = item.price - amount
  // A cheaper deposit lowers the price as well, which leaves the balance exactly as it was.
  const deposit = target.kind === 'DEPOSIT' && item.deposit !== null ? item.deposit - amount : item.deposit
  assertRule(price >= 0 && (deposit === null || (deposit >= 0 && deposit <= price)), 'REDUCTION_TOO_LARGE')
  return { ...item, price, deposit }
}

/** Whether a refund of this size could be matched with an equal price reduction. */
export function canReduceBy(item: Item, target: PaymentTarget, amount: Minor): boolean {
  try {
    reduceObligation(item, target, amount)
    return true
  } catch {
    return false
  }
}

// ---------------------------------------------------------------------------
// Corrections

/** The entries that must be voided together: one entry, or both sides of a reallocation. */
export function entriesVoidedWith(item: Item, entryId: string): LedgerEntry[] {
  const entry = requireEntry(item, entryId)
  if (!entry.reallocation) return [entry]
  return item.ledger.filter(
    (candidate) => candidate.reallocation && candidate.operationId === entry.operationId && isValidEntry(candidate),
  )
}

export function voidEntry(item: Item, entryId: string, now: Timestamp): Item {
  const entry = requireEntry(item, entryId)
  if (!isValidEntry(entry)) return item
  const voided = new Set(entriesVoidedWith(item, entryId).map((candidate) => candidate.id))
  for (const id of voided) {
    const blocking = refundsOf(item, id).some((refund) => !voided.has(refund.id))
    assertRule(!blocking, 'PAYMENT_HAS_REFUNDS')
  }
  return {
    ...item,
    ledger: item.ledger.map((candidate) => (voided.has(candidate.id) ? { ...candidate, voidedAt: now } : candidate)),
  }
}

/** Corrects an entry by voiding it and adding a linked replacement. */
export function replaceEntry(
  item: Item,
  entryId: string,
  input: EntryInput & { target: PaymentTarget },
  context: OperationContext,
): Item {
  if (wasApplied(item, context.operationId)) return item
  const entry = requireEntry(item, entryId)
  assertRule(isValidEntry(entry), 'ENTRY_VOIDED')
  assertRule(!entry.reallocation, 'REALLOCATION_LOCKED')
  assertInput(input, context.today)

  const remaining = voidEntry(item, entryId, context.now)
  // A refund always follows the payment it belongs to; only payments can move to another payable.
  const target = entry.type === 'REFUND' ? entry.target : input.target
  assertPayable(item, target)
  if (entry.type === 'REFUND') {
    const paymentId = entry.originalPaymentId as string
    const payment = requireEntry(item, paymentId)
    assertRule(input.date >= payment.date, 'REFUND_BEFORE_PAYMENT')
    assertRule(input.amount <= refundableAmount(remaining, paymentId), 'REFUND_EXCEEDS_PAYMENT')
  }
  const replacement = createEntry(context, input, {
    type: entry.type,
    target,
    originalPaymentId: entry.originalPaymentId,
    replacesId: entry.id,
  })
  return { ...remaining, ledger: [...remaining.ledger, replacement] }
}

// ---------------------------------------------------------------------------
// Overpayments

/** The largest amount that can be moved from an overpaid payable to an open one. */
export function reallocatableAmount(item: Item, from: PaymentTarget, to: PaymentTarget): Minor {
  if (sameTarget(from, to)) return 0
  const finance = computeFinance(item)
  return Math.min(findLine(finance, from)?.excess ?? 0, findLine(finance, to)?.open ?? 0)
}

/**
 * Moves an overpayment to another payable after the user confirmed it.
 *
 * It is stored as refunds on the overpaid side plus one payment on the other side. The net
 * spending does not change, and both sides share one operation so they are voided together.
 */
export function reallocateExcess(
  item: Item,
  input: { from: PaymentTarget; to: PaymentTarget; amount: Minor; note: string },
  context: OperationContext,
): Item {
  if (wasApplied(item, context.operationId)) return item
  assertRule(isValidAmount(input.amount) && input.amount > 0, 'AMOUNT_NOT_POSITIVE')
  assertPayable(item, input.to)
  assertRule(input.amount <= reallocatableAmount(item, input.from, input.to), 'REALLOCATION_INVALID')

  const entries: LedgerEntry[] = []
  let left = input.amount
  // Take the newest payments first: the last one is what caused the overpayment.
  const payments = item.ledger.filter(
    (entry) => entry.type === 'PAYMENT' && isValidEntry(entry) && sameTarget(entry.target, input.from),
  )
  for (const payment of payments.reverse()) {
    const part = Math.min(left, refundableAmount(item, payment.id))
    if (part > 0) {
      entries.push(
        createEntry(
          context,
          { amount: part, date: context.today, note: input.note },
          { type: 'REFUND', target: input.from, originalPaymentId: payment.id, reallocation: true },
        ),
      )
      left -= part
    }
    if (left === 0) break
  }
  assertRule(left === 0, 'REALLOCATION_INVALID')

  entries.push(
    createEntry(
      context,
      { amount: input.amount, date: context.today, note: input.note },
      { type: 'PAYMENT', target: input.to, reallocation: true },
    ),
  )
  return { ...item, ledger: [...item.ledger, ...entries] }
}
