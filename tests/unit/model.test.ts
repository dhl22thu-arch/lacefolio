import { describe, expect, it } from 'vitest'
import { DomainError } from '@/domain/errors'
import { computeFinance, payableLines } from '@/domain/finance'
import { assertItemInvariants, cancelOrder, confirmReceipt, restoreOrder, undoReceipt } from '@/domain/item'
import {
  reallocateExcess,
  recordPayment,
  recordRefund,
  replaceEntry,
  voidEntry,
  type OperationContext,
  type RefundOutcome,
} from '@/domain/ledger'
import { MAX_AMOUNT } from '@/domain/money'
import { buildView, computeMetrics, type MetricKey } from '@/domain/selectors'
import {
  BALANCE_TARGET,
  CURRENCIES,
  DEPOSIT_TARGET,
  FEE_MODES,
  feeTarget,
  targetKey,
  type Currency,
  type Item,
  type PaymentTarget,
} from '@/domain/types'
import { context, makeFee, makeItem, TODAY } from '../support/factories'

/**
 * Random order histories, checked against a second implementation of the specification's formulas
 * and against a cash book that only knows which amounts went out and came back.
 */

const ORDERS = 400
const STEPS = 30
const SEED = 20261223

/** Small repeatable generator (mulberry32), so a failure can be reproduced from the seed. */
function createRandom(seed: number) {
  let state = seed
  const next = () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
  const upTo = (max: number) => Math.floor(next() * (max + 1))
  return {
    upTo,
    chance: (share: number) => next() < share,
    pick: <T>(values: readonly T[]): T => values[upTo(values.length - 1)] as T,
  }
}
type Random = ReturnType<typeof createRandom>

function randomAmount(random: Random): number {
  return random.pick([0, 1, random.upTo(99), random.upTo(200_000), random.upTo(200_000), MAX_AMOUNT])
}

function randomOrder(random: Random): Item {
  const price = random.chance(0.15) ? null : randomAmount(random)
  const deposit = random.chance(0.15) ? null : random.upTo(price ?? 50_000)
  return makeItem({
    currency: random.pick(CURRENCIES),
    price,
    deposit,
    fees: Array.from({ length: random.upTo(3) }, () =>
      makeFee(random.pick(FEE_MODES), random.chance(0.15) ? null : randomAmount(random)),
    ),
    // `now` below is the same calendar day in all of these zones.
    timeZone: random.pick(['Asia/Shanghai', 'Asia/Tokyo', 'America/Los_Angeles']),
    deadline: random.pick([null, '2026-10-31', '2026-12-01', '2026-12-22', TODAY, '2026-12-31', '2027-01-01']),
  })
}

/** The formulas of the specification, written a second time with BigInt and without shared code. */
function specification(item: Item) {
  const big = (amount: number | null) => (amount === null ? null : BigInt(amount))
  const add = (a: bigint | null, b: bigint | null) => (a === null || b === null ? null : a + b)

  let planTotal = big(item.price)
  for (const fee of item.fees) if (fee.mode === 'BUNDLED') planTotal = add(planTotal, big(fee.amount))
  let expectedCost = planTotal
  const due = new Map<string, bigint | null>()
  due.set('DEPOSIT', big(item.deposit))
  due.set('BALANCE', planTotal === null || item.deposit === null ? null : planTotal - BigInt(item.deposit))
  for (const fee of item.fees) {
    if (fee.mode !== 'SEPARATE') continue
    expectedCost = add(expectedCost, big(fee.amount))
    due.set(`FEE:${fee.id}`, big(fee.amount))
  }

  const net = new Map([...due.keys()].map((key) => [key, 0n]))
  for (const entry of item.ledger) {
    if (entry.voidedAt !== null) continue
    const key = entry.target.kind === 'FEE' ? `FEE:${entry.target.feeId}` : entry.target.kind
    const signed = entry.type === 'PAYMENT' ? BigInt(entry.amount) : -BigInt(entry.amount)
    net.set(key, (net.get(key) ?? 0n) + signed)
  }

  const collecting = item.lifecycle === 'PLANNED' || item.lifecycle === 'OWNED'
  const lines = [...due].map(([key, amount]) => {
    const paid = net.get(key) ?? 0n
    const left = amount === null ? null : amount - paid
    return {
      key,
      due: amount,
      net: paid,
      open: !collecting ? 0n : left === null ? null : left > 0n ? left : 0n,
      excess: !collecting ? 0n : left === null ? null : left < 0n ? -left : 0n,
    }
  })
  return {
    planTotal,
    contractBalance: due.get('BALANCE') ?? null,
    expectedCost,
    lines,
    outstanding: lines.reduce<bigint | null>((sum, line) => add(sum, line.open), 0n),
    netPaid: lines.reduce((sum, line) => sum + line.net, 0n),
  }
}

/** The app's result in the same shape. */
function calculated(item: Item): ReturnType<typeof specification> {
  const finance = computeFinance(item)
  const big = (amount: number | null) => (amount === null ? null : BigInt(amount))
  return {
    planTotal: big(finance.planTotal),
    contractBalance: big(finance.contractBalance),
    expectedCost: big(finance.expectedCost),
    lines: payableLines(finance).map((line) => ({
      key: targetKey(line.target),
      due: big(line.due),
      net: BigInt(line.net),
      open: big(line.open),
      excess: big(line.excess),
    })),
    outstanding: big(finance.outstanding),
    netPaid: BigInt(finance.netPaid),
  }
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    Object.values(value).forEach(deepFreeze)
  }
  return value
}

interface Step {
  name: string
  /** What the cash book expects if the step is accepted. */
  cash: number
  apply: (item: Item) => Item
  /** Repeating the same operation must change nothing. */
  repeatable: boolean
}

function randomStep(item: Item, random: Random): Step | null {
  const operation: OperationContext = context()
  const input = { amount: randomAmount(random), date: random.pick([TODAY, '2026-12-01', '2026-11-05']), note: '' }
  const targets: PaymentTarget[] = [DEPOSIT_TARGET, BALANCE_TARGET, ...item.fees.map((fee) => feeTarget(fee.id))]
  const live = item.ledger.filter((entry) => entry.voidedAt === null)
  const plain = (name: string, apply: (item: Item) => Item): Step => ({ name, cash: 0, apply, repeatable: false })

  switch (random.upTo(11)) {
    case 0:
    case 1:
    case 2:
    case 3: {
      const target = random.pick(targets)
      return { name: 'pay', cash: input.amount, repeatable: true, apply: (before) => recordPayment(before, { ...input, target }, operation) }
    }
    case 4:
    case 5: {
      const payment = random.pick(live.filter((entry) => entry.type === 'PAYMENT'))
      if (!payment) return null
      const outcome = random.pick<RefundOutcome>(['REOPEN', 'REOPEN', 'REDUCE', 'REDUCE', 'CANCEL'])
      const amount = random.upTo(payment.amount)
      return {
        name: `refund ${outcome}`,
        cash: -amount,
        repeatable: true,
        apply: (before) =>
          recordRefund(before, { ...input, amount, date: TODAY, originalPaymentId: payment.id, outcome }, operation),
      }
    }
    case 6: {
      const entry = random.pick(live)
      if (!entry) return null
      const direction = entry.type === 'PAYMENT' ? -1 : 1
      return {
        name: entry.reallocation ? 'void transfer' : 'void',
        cash: entry.reallocation ? 0 : direction * entry.amount,
        repeatable: false,
        apply: (before) => voidEntry(before, entry.id, operation.now),
      }
    }
    case 7: {
      const entry = random.pick(live)
      if (!entry) return null
      const target = random.pick(targets)
      const direction = entry.type === 'PAYMENT' ? 1 : -1
      return {
        name: `correct ${entry.type.toLowerCase()}`,
        cash: direction * (input.amount - entry.amount),
        repeatable: true,
        apply: (before) => replaceEntry(before, entry.id, { ...input, date: TODAY, target }, operation),
      }
    }
    case 8: {
      const lines = payableLines(computeFinance(item))
      const from = random.pick(lines.filter((line) => (line.excess ?? 0) > 0))
      const to = random.pick(lines.filter((line) => (line.open ?? 0) > 0))
      if (!from || !to) return null
      const amount = Math.min(from.excess ?? 0, to.open ?? 0)
      return {
        name: 'transfer',
        cash: 0,
        repeatable: true,
        apply: (before) => reallocateExcess(before, { from: from.target, to: to.target, amount, note: '' }, operation),
      }
    }
    case 9:
      return plain('receive', (before) => confirmReceipt(before, TODAY))
    case 10:
      return plain('undo receipt', undoReceipt)
    default:
      return item.lifecycle === 'CANCELLED' ? plain('restore', restoreOrder) : random.chance(0.3) ? plain('cancel', (before) => cancelOrder(before, TODAY)) : null
  }
}

describe('random order histories', () => {
  const random = createRandom(SEED)
  const accepted = new Map<string, number>()
  const orders: Item[] = []

  it('always match the formulas and the money that really moved', () => {
    for (let index = 0; index < ORDERS; index += 1) {
      let item = deepFreeze(randomOrder(random))
      let cash = 0
      for (let count = 0; count < STEPS; count += 1) {
        const step = randomStep(item, random)
        if (!step) continue
        const before = item
        let after: Item
        try {
          // The frozen input makes any hidden change to earlier history throw a TypeError.
          after = deepFreeze(step.apply(before))
        } catch (error) {
          if (!(error instanceof DomainError)) throw error
          continue
        }
        accepted.set(step.name, (accepted.get(step.name) ?? 0) + 1)
        cash += step.cash
        assertItemInvariants(after)

        const actual = calculated(after)
        expect(actual, `${step.name} in order ${index}, step ${count}`).toEqual(specification(after))
        expect(actual.netPaid, `cash book after ${step.name} in order ${index}, step ${count}`).toBe(BigInt(cash))
        if (step.repeatable) expect(step.apply(after)).toBe(after)
        if (step.name === 'refund REDUCE' && before.lifecycle !== 'CANCELLED') {
          // Refund and price reduction cancel each other out: nothing is owed again.
          expect(actual.lines.map((line) => line.open)).toEqual(calculated(before).lines.map((line) => line.open))
        }
        // History only grows; entries are never removed or rewritten, apart from being voided.
        expect(after.ledger.slice(0, before.ledger.length).map((entry) => ({ ...entry, voidedAt: null }))).toEqual(
          before.ledger.map((entry) => ({ ...entry, voidedAt: null })),
        )
        item = after
      }
      orders.push(item)
    }
  })

  it('covered every kind of operation', () => {
    const names = ['pay', 'refund REOPEN', 'refund REDUCE', 'refund CANCEL', 'void', 'void transfer', 'correct payment', 'correct refund', 'transfer', 'receive', 'undo receipt', 'cancel', 'restore']
    expect(names.filter((name) => (accepted.get(name) ?? 0) < 20)).toEqual([])
  })

  it('add up to the summary totals, separately for each currency', () => {
    const now = new Date('2026-12-23T12:00:00Z')
    const metrics = computeMetrics(orders.map((item) => buildView(item, now)))
    const expected = (amountOf: (item: Item, spec: ReturnType<typeof specification>) => bigint | null) => {
      const totals = new Map<Currency, bigint>()
      for (const item of orders) {
        const amount = amountOf(item, specification(item)) ?? 0n
        if (amount !== 0n) totals.set(item.currency, (totals.get(item.currency) ?? 0n) + amount)
      }
      return totals
    }
    const actual = (key: MetricKey) =>
      new Map(Object.entries(metrics[key].totals).map(([currency, amount]) => [currency as Currency, BigInt(amount)]))
    const line = (spec: ReturnType<typeof specification>, key: string) => spec.lines.find((entry) => entry.key === key)

    expect(actual('DEPOSIT_PAID')).toEqual(expected((_, spec) => line(spec, 'DEPOSIT')?.net ?? null))
    expect(actual('BALANCE_PAID')).toEqual(expected((_, spec) => line(spec, 'BALANCE')?.net ?? null))
    expect(actual('MONTH_DUE')).toEqual(
      expected((item, spec) => (item.deadline?.startsWith('2026-12') ? (line(spec, 'BALANCE')?.open ?? null) : null)),
    )
    expect(actual('OVERDUE')).toEqual(
      expected((item, spec) => (item.deadline !== null && item.deadline < TODAY ? (line(spec, 'BALANCE')?.open ?? null) : null)),
    )
    expect(actual('OVERDUE').size).toBe(CURRENCIES.length)
  })
})
