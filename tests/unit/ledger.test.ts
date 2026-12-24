import { describe, expect, it } from 'vitest'
import { DomainError, type DomainErrorCode } from '@/domain/errors'
import { computeFinance } from '@/domain/finance'
import { assertEditAllowed, assertItemInvariants, cancelOrder, financeImpact } from '@/domain/item'
import {
  canReduceBy,
  reallocatableAmount,
  reallocateExcess,
  recordPayment,
  recordRefund,
  refundableAmount,
  replaceEntry,
  voidEntry,
  type RefundOutcome,
} from '@/domain/ledger'
import { BALANCE_TARGET, DEPOSIT_TARGET, feeTarget, type Item, type LedgerEntry } from '@/domain/types'
import { context, makeFee, makeItem, NOW, pay, payBalance, payDeposit, TODAY, yuan } from '../support/factories'

function expectError(code: DomainErrorCode, action: () => unknown): void {
  let caught: unknown
  try {
    action()
  } catch (error) {
    caught = error
  }
  expect(caught).toBeInstanceOf(DomainError)
  expect((caught as DomainError).code).toBe(code)
}

const last = (item: Item) => item.ledger.at(-1) as LedgerEntry

function refund(item: Item, paymentId: string, amount: number, outcome: RefundOutcome = 'REOPEN', date = TODAY): Item {
  return recordRefund(item, { originalPaymentId: paymentId, amount, date, note: '', outcome }, context())
}

const settled = () => payBalance(payDeposit(makeItem(), yuan(300)), yuan(700))

describe('payments', () => {
  it('applies one operation only once', () => {
    const operation = context()
    const input = { target: BALANCE_TARGET, amount: yuan(700), date: TODAY, note: '' }
    const once = recordPayment(makeItem(), input, operation)
    const twice = recordPayment(once, input, operation)
    expect(twice).toBe(once)
    expect(twice.ledger).toHaveLength(1)
  })

  it('never mutates the previous state', () => {
    const item = makeItem()
    const snapshot = structuredClone(item)
    payDeposit(item, yuan(100))
    expect(item).toEqual(snapshot)
  })

  it('rejects impossible payments', () => {
    const fee = makeFee('BUNDLED', yuan(20))
    const item = makeItem({ fees: [fee] })
    expectError('AMOUNT_NOT_POSITIVE', () => payDeposit(item, 0))
    expectError('INVALID_AMOUNT', () => payDeposit(item, 0.5))
    expectError('INVALID_AMOUNT', () => payDeposit(item, -100))
    expectError('INVALID_DATE', () => payDeposit(item, 100, '2026-02-30'))
    expectError('FUTURE_DATE', () => payDeposit(item, 100, '2026-12-24'))
    expectError('UNKNOWN_TARGET', () => pay(item, feeTarget('missing'), 100))
    expectError('FEE_NOT_SEPARATE', () => pay(item, feeTarget(fee.id), 100))
    expectError('NOT_COLLECTIBLE', () => payDeposit(cancelOrder(item, TODAY), 100))
  })
})

describe('acceptance 8: refunds', () => {
  it('reopens the obligation', () => {
    const item = settled()
    const refunded = refund(item, last(item).id, yuan(100))
    const finance = computeFinance(refunded)
    expect(finance.balance.open).toBe(yuan(100))
    expect(finance.outstanding).toBe(yuan(100))
    expect(finance.netPaid).toBe(yuan(900))
  })

  it('reopens nothing when the price drops by the same amount', () => {
    const item = settled()
    const refunded = refund(item, last(item).id, yuan(100), 'REDUCE')
    const finance = computeFinance(refunded)
    expect(refunded.price).toBe(yuan(900))
    expect(refunded.deposit).toBe(yuan(300))
    expect(finance.balance.open).toBe(0)
    expect(finance.outstanding).toBe(0)
    expect(finance.settled).toBe(true)
  })

  it('lowers the matching amount for deposits and separate fees too', () => {
    const paid = payDeposit(makeItem(), yuan(300))
    const cheaperDeposit = refund(paid, last(paid).id, yuan(50), 'REDUCE')
    expect(cheaperDeposit).toMatchObject({ price: yuan(950), deposit: yuan(250) })
    expect(computeFinance(cheaperDeposit).contractBalance).toBe(yuan(700))
    expect(computeFinance(cheaperDeposit).deposit.open).toBe(0)

    const fee = makeFee('SEPARATE', yuan(30))
    const feePaid = pay(makeItem({ fees: [fee] }), feeTarget(fee.id), yuan(30))
    const cheaperFee = refund(feePaid, last(feePaid).id, yuan(10), 'REDUCE')
    expect(cheaperFee.fees[0]?.amount).toBe(yuan(20))
    expect(cheaperFee.price).toBe(yuan(1000))
    expect(computeFinance(cheaperFee).fees[0]?.open).toBe(0)
  })

  it('cancels the order when that is what happened', () => {
    const item = settled()
    const cancelled = refund(item, last(item).id, yuan(700), 'CANCEL')
    expect(cancelled).toMatchObject({ lifecycle: 'CANCELLED', cancelledDate: TODAY })
    expect(computeFinance(cancelled)).toMatchObject({ outstanding: 0, netPaid: yuan(300) })
  })

  it('still accepts refunds after cancellation without inventing obligations', () => {
    const cancelled = cancelOrder(payDeposit(makeItem(), yuan(300)), TODAY)
    const refunded = refund(cancelled, last(cancelled).id, yuan(100))
    expect(refunded.lifecycle).toBe('CANCELLED')
    expect(computeFinance(refunded)).toMatchObject({ outstanding: 0, netPaid: yuan(200) })
  })

  it('rejects excess and orphaned refunds', () => {
    const item = settled()
    const paymentId = last(item).id
    expectError('REFUND_EXCEEDS_PAYMENT', () => refund(item, paymentId, yuan(700.01)))
    const once = refund(item, paymentId, yuan(500))
    expect(refundableAmount(once, paymentId)).toBe(yuan(200))
    expectError('REFUND_EXCEEDS_PAYMENT', () => refund(once, paymentId, yuan(200.01)))
    expectError('REFUND_WITHOUT_PAYMENT', () => refund(item, 'missing', 100))
    expectError('REFUND_WITHOUT_PAYMENT', () => refund(once, last(once).id, 100))
    expectError('REFUND_WITHOUT_PAYMENT', () => refund(voidEntry(item, paymentId, NOW), paymentId, 100))
    const earlier = payBalance(payDeposit(makeItem(), yuan(300)), yuan(700), '2026-12-20')
    expectError('REFUND_BEFORE_PAYMENT', () => refund(earlier, last(earlier).id, 100, 'REOPEN', '2026-12-19'))
  })

  it('blocks price reductions that contradict the contract', () => {
    const unknown = payDeposit(makeItem({ price: null }), yuan(300))
    expectError('PRICE_UNKNOWN', () => refund(unknown, last(unknown).id, yuan(100), 'REDUCE'))
    const item = settled()
    expect(canReduceBy(item, BALANCE_TARGET, yuan(700))).toBe(true)
    // An overpaid balance can be refunded further than the price could ever drop.
    const overpaid = payBalance(payDeposit(makeItem(), yuan(300)), yuan(800))
    expectError('REDUCTION_TOO_LARGE', () => refund(overpaid, last(overpaid).id, yuan(800), 'REDUCE'))
  })
})

describe('corrections keep history', () => {
  it('voids an entry without deleting it', () => {
    const item = settled()
    const voided = voidEntry(item, last(item).id, NOW)
    expect(voided.ledger).toHaveLength(2)
    expect(last(voided).voidedAt).toBe(NOW)
    expect(computeFinance(voided).balance.open).toBe(yuan(700))
    expect(voidEntry(voided, last(voided).id, NOW)).toBe(voided)
  })

  it('replaces an entry and links the correction', () => {
    const item = payDeposit(makeItem(), yuan(30))
    const wrong = last(item)
    const fixed = replaceEntry(
      item,
      wrong.id,
      { target: DEPOSIT_TARGET, amount: yuan(300), date: '2026-12-20', note: '少输了一个零' },
      context(),
    )
    expect(fixed.ledger).toHaveLength(2)
    expect(fixed.ledger[0]).toMatchObject({ id: wrong.id, amount: yuan(30), voidedAt: NOW })
    expect(last(fixed)).toMatchObject({ replacesId: wrong.id, amount: yuan(300), date: '2026-12-20', voidedAt: null })
    expect(computeFinance(fixed).deposit).toMatchObject({ net: yuan(300), open: 0 })
    assertItemInvariants(fixed)
  })

  it('can move a payment that was filed under the wrong payable', () => {
    const item = payDeposit(makeItem(), yuan(300))
    const moved = replaceEntry(
      item,
      last(item).id,
      { target: BALANCE_TARGET, amount: yuan(300), date: TODAY, note: '' },
      context(),
    )
    expect(computeFinance(moved)).toMatchObject({ deposit: { net: 0 }, balance: { net: yuan(300) } })
  })

  it('protects payments that already have refunds', () => {
    const item = settled()
    const payment = last(item)
    const refunded = refund(item, payment.id, yuan(100))
    expectError('PAYMENT_HAS_REFUNDS', () => voidEntry(refunded, payment.id, NOW))
    const input = { target: BALANCE_TARGET, amount: yuan(50), date: TODAY, note: '' }
    expectError('PAYMENT_HAS_REFUNDS', () => replaceEntry(refunded, payment.id, input, context()))
    // Once the refund is voided the payment can be corrected again.
    expect(voidEntry(voidEntry(refunded, last(refunded).id, NOW), payment.id, NOW).ledger).toHaveLength(3)
  })

  it('validates corrected refunds against the original payment', () => {
    const item = settled()
    const payment = last(item)
    const refunded = refund(item, payment.id, yuan(700))
    const input = { target: BALANCE_TARGET, date: TODAY, note: '' }
    const smaller = replaceEntry(refunded, last(refunded).id, { ...input, amount: yuan(600) }, context())
    expect(refundableAmount(smaller, payment.id)).toBe(yuan(100))
    expect(last(smaller)).toMatchObject({ type: 'REFUND', originalPaymentId: payment.id })
    expectError('REFUND_EXCEEDS_PAYMENT', () =>
      replaceEntry(refunded, last(refunded).id, { ...input, amount: yuan(701) }, context()),
    )
  })
})

describe('moving an overpayment', () => {
  const overpaid = () => payDeposit(makeItem(), yuan(320))
  const move = (item: Item, amount: number, operation = context()) =>
    reallocateExcess(item, { from: DEPOSIT_TARGET, to: BALANCE_TARGET, amount, note: '' }, operation)

  it('keeps spending constant and shifts the amount', () => {
    const item = overpaid()
    expect(reallocatableAmount(item, DEPOSIT_TARGET, BALANCE_TARGET)).toBe(yuan(20))
    const moved = move(item, yuan(20))
    const finance = computeFinance(moved)
    expect(finance.deposit).toMatchObject({ net: yuan(300), excess: 0 })
    expect(finance.balance).toMatchObject({ net: yuan(20), open: yuan(680) })
    expect(finance.netPaid).toBe(yuan(320))
    assertItemInvariants(moved)
  })

  it('splits across several payments when needed', () => {
    const item = payDeposit(payDeposit(payDeposit(makeItem(), yuan(300)), yuan(15)), yuan(10))
    const moved = move(item, yuan(25))
    expect(moved.ledger.filter((entry) => entry.reallocation)).toHaveLength(3)
    expect(computeFinance(moved).deposit).toMatchObject({ net: yuan(300), excess: 0 })
    assertItemInvariants(moved)
  })

  it('rejects more than the excess or more than the other side needs', () => {
    expectError('REALLOCATION_INVALID', () => move(overpaid(), yuan(20.01)))
    const nearlyDone = payBalance(overpaid(), yuan(695))
    expect(reallocatableAmount(nearlyDone, DEPOSIT_TARGET, BALANCE_TARGET)).toBe(yuan(5))
    expectError('REALLOCATION_INVALID', () => move(nearlyDone, yuan(20)))
  })

  it('is voided as a whole and cannot be half-corrected', () => {
    const moved = move(overpaid(), yuan(20))
    expectError('REALLOCATION_LOCKED', () =>
      replaceEntry(moved, last(moved).id, { target: BALANCE_TARGET, amount: 1, date: TODAY, note: '' }, context()),
    )
    const undone = voidEntry(moved, last(moved).id, NOW)
    expect(computeFinance(undone).deposit.excess).toBe(yuan(20))
    expect(computeFinance(undone).balance.net).toBe(0)
  })

  it('applies one operation only once', () => {
    const operation = context()
    const once = move(overpaid(), yuan(20), operation)
    expect(move(once, yuan(20), operation)).toBe(once)
  })
})

describe('editing with existing payments', () => {
  it('locks the currency once any transaction exists', () => {
    const item = payDeposit(makeItem(), yuan(300))
    expectError('CURRENCY_LOCKED', () => assertEditAllowed(item, { ...item, currency: 'JPY' }))
    expect(() => assertEditAllowed(makeItem(), { ...makeItem(), currency: 'JPY' })).not.toThrow()
  })

  it('blocks changes that would orphan a fee payment', () => {
    const fee = makeFee('SEPARATE', yuan(30))
    const item = pay(makeItem({ fees: [fee] }), feeTarget(fee.id), yuan(30))
    expectError('FEE_HAS_ENTRIES', () => assertEditAllowed(item, { ...item, fees: [] }))
    const included = { ...item, fees: [{ ...fee, mode: 'INCLUDED' as const }] }
    expectError('FEE_MODE_LOCKED', () => assertEditAllowed(item, included))
    expect(() => assertEditAllowed(item, { ...item, fees: [{ ...fee, amount: yuan(20) }] })).not.toThrow()

    const voided = voidEntry(item, last(item).id, NOW)
    expect(() => assertEditAllowed(voided, { ...voided, fees: included.fees })).not.toThrow()
    expectError('FEE_HAS_ENTRIES', () => assertEditAllowed(voided, { ...voided, fees: [] }))
  })

  it('preserves payments across price changes and shows the impact', () => {
    const item = settled()
    const cheaper = { ...item, price: yuan(900) }
    expect(computeFinance(cheaper).balance).toMatchObject({ net: yuan(700), excess: yuan(100) })
    expect(financeImpact(item, cheaper)).toEqual([
      { key: 'planTotal', before: yuan(1000), after: yuan(900) },
      { key: 'contractBalance', before: yuan(700), after: yuan(600) },
      { key: 'excess', before: 0, after: yuan(100) },
    ])
    const dearer = { ...item, price: yuan(1100) }
    expect(computeFinance(dearer).outstanding).toBe(yuan(100))
  })
})

describe('invariants', () => {
  it('rejects a deposit above a known price but accepts it while the price is unknown', () => {
    expectError('DEPOSIT_EXCEEDS_PRICE', () => assertItemInvariants(makeItem({ deposit: yuan(1001) })))
    expect(() => assertItemInvariants(makeItem({ price: null, deposit: yuan(1001) }))).not.toThrow()
  })

  it('rejects inconsistent lifecycles, ids and amounts', () => {
    expectError('INVALID_LIFECYCLE', () => assertItemInvariants(makeItem({ lifecycle: 'WISHLIST' })))
    expectError('INVALID_LIFECYCLE', () => assertItemInvariants(makeItem({ hasPaymentPlan: false })))
    expectError('NAME_REQUIRED', () => assertItemInvariants(makeItem({ name: '  ' })))
    expectError('INVALID_AMOUNT', () => assertItemInvariants(makeItem({ price: 10.5 })))
    expectError('INVALID_ID', () => assertItemInvariants(makeItem({ id: '../etc' })))
    expectError('INVALID_TIME_ZONE', () => assertItemInvariants(makeItem({ timeZone: 'Nowhere' })))
  })
})
