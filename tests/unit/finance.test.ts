import { describe, expect, it } from 'vitest'
import { computeFinance, nextStep, paymentStage } from '@/domain/finance'
import { cancelOrder, confirmReceipt } from '@/domain/item'
import { feeTarget } from '@/domain/types'
import { computeUrgency } from '@/domain/urgency'
import { makeFee, makeItem, pay, payBalance, payDeposit, TODAY, yuan } from '../support/factories'

const now = new Date('2026-12-23T04:00:00Z')

describe('acceptance 1-3: deposit and balance', () => {
  it('1. P = 1000 and D = 300 without payments', () => {
    const finance = computeFinance(makeItem())
    expect(finance.contractBalance).toBe(yuan(700))
    expect(finance.outstanding).toBe(yuan(1000))
    expect(finance.planTotal).toBe(yuan(1000))
    expect(finance.netPaid).toBe(0)
    expect(finance.progress).toBe(0)
  })

  it('2. a partial deposit leaves the contractual balance alone', () => {
    const finance = computeFinance(payDeposit(makeItem(), yuan(100)))
    expect(finance.deposit.open).toBe(yuan(200))
    expect(finance.balance.open).toBe(yuan(700))
    expect(finance.contractBalance).toBe(yuan(700))
  })

  it('3. several payments count toward one balance', () => {
    let item = payDeposit(makeItem(), yuan(300))
    item = payBalance(item, yuan(200))
    item = payBalance(item, yuan(300))
    const finance = computeFinance(item)
    expect(finance.balance.open).toBe(yuan(200))
    expect(finance.outstanding).toBe(yuan(200))
    expect(finance.progress).toBeCloseTo(0.8)
  })
})

describe('acceptance 4: zero and unknown are distinct', () => {
  it('zero deposit: the whole price is the balance', () => {
    const item = makeItem({ deposit: 0 })
    const finance = computeFinance(item)
    expect(finance.deposit.open).toBe(0)
    expect(finance.contractBalance).toBe(yuan(1000))
    expect(paymentStage(item, finance)).toBe('FULL_DUE')
  })

  it('zero balance: nothing to top up, but the deposit is still owed', () => {
    const item = makeItem({ price: yuan(300), deposit: yuan(300) })
    const finance = computeFinance(item)
    expect(finance.contractBalance).toBe(0)
    expect(finance.balance.open).toBe(0)
    expect(finance.outstanding).toBe(yuan(300))
    expect(finance.settled).toBe(false)
    expect(paymentStage(item, finance)).toBe('DEPOSIT_DUE')
  })

  it('unknown deposit: balance and outstanding are unknown, the plan total is not', () => {
    const item = makeItem({ deposit: null })
    const finance = computeFinance(item)
    expect(finance.planTotal).toBe(yuan(1000))
    expect(finance.contractBalance).toBeNull()
    expect(finance.outstanding).toBeNull()
    expect(paymentStage(item, finance)).toBe('UNCONFIRMED')
  })

  it('unknown price: known parts are reported separately and the deposit can be paid', () => {
    const fee = makeFee('SEPARATE', yuan(30))
    const item = makeItem({ price: null, fees: [fee, makeFee('BUNDLED', yuan(20))] })
    const before = computeFinance(item)
    expect(before.planTotal).toBeNull()
    expect(before.planTotalKnown).toBe(yuan(20))
    expect(before.contractBalance).toBeNull()
    expect(before.outstanding).toBeNull()
    expect(before.outstandingKnown).toBe(yuan(330))

    const paid = pay(payDeposit(item, yuan(300)), feeTarget(fee.id), yuan(30))
    const after = computeFinance(paid)
    expect(after.deposit.open).toBe(0)
    expect(after.outstanding).toBeNull()
    expect(after.outstandingKnown).toBe(0)
    // Everything known is paid, yet the record must not look finished.
    expect(after.settled).toBe(false)
    expect(paymentStage(paid, after)).toBe('UNCONFIRMED')
    expect(nextStep(paid, after).kind).toBe('CONFIRM_AMOUNT')
  })

  it('free item: known to cost nothing and therefore settled', () => {
    const item = makeItem({ price: 0, deposit: 0 })
    const finance = computeFinance(item)
    expect(finance.expectedCost).toBe(0)
    expect(finance.settled).toBe(true)
    expect(finance.progress).toBe(1)
    expect(paymentStage(item, finance)).toBe('SETTLED')
  })

  it('unknown fees only affect the totals they belong to', () => {
    const bundled = computeFinance(makeItem({ fees: [makeFee('BUNDLED', null)] }))
    expect(bundled.contractBalance).toBeNull()
    expect(bundled.planTotalKnown).toBe(yuan(1000))

    const separate = computeFinance(makeItem({ fees: [makeFee('SEPARATE', null)] }))
    expect(separate.contractBalance).toBe(yuan(700))
    expect(separate.expectedCost).toBeNull()
    expect(separate.expectedCostKnown).toBe(yuan(1000))
    expect(separate.outstanding).toBeNull()
    expect(separate.outstandingKnown).toBe(yuan(1000))

    const included = computeFinance(makeItem({ fees: [makeFee('INCLUDED', null)] }))
    expect(included.outstanding).toBe(yuan(1000))
    expect(included.expectedCost).toBe(yuan(1000))
  })
})

describe('acceptance 5: fee modes', () => {
  it.each([
    ['INCLUDED', 700, 1000],
    ['BUNDLED', 720, 1020],
    ['SEPARATE', 700, 1020],
  ] as const)('%s fee of 20', (mode, balance, cost) => {
    const finance = computeFinance(makeItem({ fees: [makeFee(mode, yuan(20))] }))
    expect(finance.contractBalance).toBe(yuan(balance))
    expect(finance.expectedCost).toBe(yuan(cost))
  })
})

describe('acceptance 6: the combined example', () => {
  const fee = makeFee('SEPARATE', yuan(30))
  const base = makeItem({
    price: yuan(1280),
    deposit: yuan(300),
    fees: [makeFee('BUNDLED', yuan(20)), fee],
    deadline: '2026-12-26',
  })
  const partly = payBalance(payDeposit(base, yuan(300)), yuan(400))

  it('derives every total', () => {
    const finance = computeFinance(partly)
    expect(finance.planTotal).toBe(yuan(1300))
    expect(finance.contractBalance).toBe(yuan(1000))
    expect(finance.balance.open).toBe(yuan(600))
    expect(finance.outstanding).toBe(yuan(630))
    expect(computeUrgency(partly, finance, now).level).toBe('UPCOMING')
  })

  it('stops balance reminders once the balance is paid, while the fee stays due', () => {
    const item = payBalance(partly, yuan(600))
    const finance = computeFinance(item)
    expect(finance.balance.open).toBe(0)
    expect(finance.outstanding).toBe(yuan(30))
    expect(computeUrgency(item, finance, now)).toMatchObject({ level: 'CLEAR', highlight: false })
    expect(paymentStage(item, finance)).toBe('FEES_DUE')
    expect(nextStep(item, finance)).toMatchObject({ kind: 'PAY', amount: yuan(30), line: { target: feeTarget(fee.id) } })
  })
})

describe('acceptance 7: overpayment', () => {
  it('reports the excess and leaves the contract alone', () => {
    const finance = computeFinance(payDeposit(makeItem(), yuan(320)))
    expect(finance.deposit.excess).toBe(yuan(20))
    expect(finance.deposit.open).toBe(0)
    expect(finance.contractBalance).toBe(yuan(700))
    expect(finance.balance.open).toBe(yuan(700))
    expect(finance.outstanding).toBe(yuan(700))
    // The extra 20 must not make the order look more complete than it is.
    expect(finance.progress).toBeCloseTo(0.3)
  })
})

describe('acceptance 9: cancellation and receipt', () => {
  it('removes obligations and keeps the actual spending', () => {
    const cancelled = cancelOrder(payDeposit(makeItem({ deadline: '2026-12-01' }), yuan(300)), TODAY)
    const finance = computeFinance(cancelled)
    expect(finance.outstanding).toBe(0)
    expect(finance.balance.open).toBe(0)
    expect(finance.excessKnown).toBe(0)
    expect(finance.deposit.net).toBe(yuan(300))
    expect(finance.netPaid).toBe(yuan(300))
    expect(finance.settled).toBe(false)
    expect(computeUrgency(cancelled, finance, now).level).toBe('INACTIVE')
    expect(nextStep(cancelled, finance).kind).toBe('NONE')
  })

  it('keeps unpaid money payable after the dress arrived', () => {
    const owned = confirmReceipt(payDeposit(makeItem(), yuan(300)), TODAY)
    const finance = computeFinance(owned)
    expect(owned.lifecycle).toBe('OWNED')
    expect(finance.outstanding).toBe(yuan(700))
    expect(nextStep(owned, finance).kind).toBe('PAY')
  })
})

describe('next step', () => {
  it('goes from deposit to balance to fee to receipt', () => {
    const fee = makeFee('SEPARATE', yuan(30))
    let item = makeItem({ fees: [fee] })
    const step = () => nextStep(item, computeFinance(item))
    expect(step()).toMatchObject({ kind: 'PAY', amount: yuan(300), line: { target: { kind: 'DEPOSIT' } } })
    item = payDeposit(item, yuan(300))
    expect(step()).toMatchObject({ kind: 'PAY', amount: yuan(700), line: { target: { kind: 'BALANCE' } } })
    item = payBalance(item, yuan(700))
    expect(step()).toMatchObject({ kind: 'PAY', amount: yuan(30), line: { target: { kind: 'FEE' } } })
    item = pay(item, feeTarget(fee.id), yuan(30))
    expect(step()).toEqual({ kind: 'CONFIRM_RECEIPT' })
    item = confirmReceipt(item, TODAY)
    expect(step()).toEqual({ kind: 'NONE' })
  })
})
