import { sumMoney } from './money'
import {
  BALANCE_TARGET,
  DEPOSIT_TARGET,
  feeTarget,
  sameTarget,
  type Currency,
  type Fee,
  type Item,
  type LedgerEntry,
  type Minor,
  type PaymentTarget,
} from './types'

/**
 * The single source of truth for every amount in the app.
 *
 *   PlanTotal        = P + sum(BUNDLED)
 *   ContractBalance  = PlanTotal - D
 *   ExpectedCost     = PlanTotal + sum(SEPARATE)
 *   NetPaid(x)       = valid payments - valid refunds
 *   Open(x)          = max(Due(x) - NetPaid(x), 0)
 *   Excess(x)        = max(NetPaid(x) - Due(x), 0)
 *   TotalOutstanding = Open(deposit) + Open(balance) + sum(Open(each separate fee))
 *
 * `null` means a required input is unknown. Unknown spreads through a formula instead of
 * counting as zero, and the known part is reported next to it.
 */

/** One payable: the deposit, the balance or a separate fee. */
export interface PayableLine {
  target: PaymentTarget
  /** Contractual amount. */
  due: Minor | null
  /** Sum of valid payments before refunds. */
  paid: Minor
  refunded: Minor
  /** NetPaid */
  net: Minor
  /** Still to pay. Zero when nothing is being collected (wish, cancelled, no plan). */
  open: Minor | null
  /** Paid beyond the amount due. */
  excess: Minor | null
}

export interface FeeLine extends PayableLine {
  fee: Fee
}

export interface ItemFinance {
  currency: Currency
  /** True while payments are being collected: a planned or owned item with a payment plan. */
  collectible: boolean
  price: Minor | null
  planTotal: Minor | null
  planTotalKnown: Minor
  contractBalance: Minor | null
  expectedCost: Minor | null
  expectedCostKnown: Minor
  deposit: PayableLine
  balance: PayableLine
  /** Separate fees only; included and bundled fees are not payables of their own. */
  fees: FeeLine[]
  outstanding: Minor | null
  outstandingKnown: Minor
  excessKnown: Minor
  /** Net amount actually spent on this item, across every payable. */
  netPaid: Minor
  /** Every required input is known and nothing is left to pay. */
  settled: boolean
  /** Share of the expected cost already covered (0..1); `null` when the cost is unknown. */
  progress: number | null
}

/** Adds amounts, or returns `null` as soon as one of them is unknown. */
function sumOrUnknown(amounts: (Minor | null)[]): Minor | null {
  return amounts.includes(null) ? null : sumMoney(amounts as Minor[])
}

function sumKnown(amounts: (Minor | null)[]): Minor {
  return sumMoney(amounts.filter((amount): amount is Minor => amount !== null))
}

export function isCollectible(item: Pick<Item, 'lifecycle' | 'hasPaymentPlan'>): boolean {
  return item.hasPaymentPlan && (item.lifecycle === 'PLANNED' || item.lifecycle === 'OWNED')
}

function buildLine(
  target: PaymentTarget,
  due: Minor | null,
  ledger: LedgerEntry[],
  collectible: boolean,
): PayableLine {
  const valid = ledger.filter((entry) => entry.voidedAt === null && sameTarget(entry.target, target))
  const paid = sumMoney(valid.filter((entry) => entry.type === 'PAYMENT').map((entry) => entry.amount))
  const refunded = sumMoney(valid.filter((entry) => entry.type === 'REFUND').map((entry) => entry.amount))
  const net = paid - refunded
  // A cancelled order owes nothing, and what was paid is spending, not an overpayment.
  if (!collectible) return { target, due, paid, refunded, net, open: 0, excess: 0 }
  return {
    target,
    due,
    paid,
    refunded,
    net,
    open: due === null ? null : Math.max(due - net, 0),
    excess: due === null ? null : Math.max(net - due, 0),
  }
}

export function computeFinance(item: Item): ItemFinance {
  const collectible = isCollectible(item)
  const bundled = item.fees.filter((fee) => fee.mode === 'BUNDLED').map((fee) => fee.amount)
  const separate = item.fees.filter((fee) => fee.mode === 'SEPARATE')
  const separateAmounts = separate.map((fee) => fee.amount)

  const planTotal = sumOrUnknown([item.price, ...bundled])
  const planTotalKnown = sumKnown([item.price, ...bundled])
  const contractBalance = planTotal === null || item.deposit === null ? null : planTotal - item.deposit
  const expectedCost = sumOrUnknown([planTotal, ...separateAmounts])
  const expectedCostKnown = sumKnown([planTotalKnown, ...separateAmounts])

  const deposit = buildLine(DEPOSIT_TARGET, item.deposit, item.ledger, collectible)
  const balance = buildLine(BALANCE_TARGET, contractBalance, item.ledger, collectible)
  const fees = separate.map((fee) => ({
    ...buildLine(feeTarget(fee.id), fee.amount, item.ledger, collectible),
    fee,
  }))
  const lines: PayableLine[] = [deposit, balance, ...fees]

  const outstanding = sumOrUnknown(lines.map((line) => line.open))
  const netPaid = sumMoney(lines.map((line) => line.net))

  return {
    currency: item.currency,
    collectible,
    price: item.price,
    planTotal,
    planTotalKnown,
    contractBalance,
    expectedCost,
    expectedCostKnown,
    deposit,
    balance,
    fees,
    outstanding,
    outstandingKnown: sumKnown(lines.map((line) => line.open)),
    excessKnown: sumKnown(lines.map((line) => line.excess)),
    netPaid,
    settled: collectible && outstanding === 0,
    progress: paymentProgress({ deposit, balance, fees, planTotal, expectedCost }),
  }
}

/** Overpaying one payable must not hide that another one is still open, so each is capped at its due. */
function paymentProgress(
  finance: Pick<ItemFinance, 'deposit' | 'balance' | 'fees' | 'planTotal' | 'expectedCost'>,
): number | null {
  const { deposit, balance, fees, planTotal, expectedCost } = finance
  if (planTotal === null || expectedCost === null) return null
  if (expectedCost === 0) return 1
  const covered = (line: PayableLine) => Math.min(line.net, line.due ?? 0)
  const contract =
    deposit.due === null ? Math.min(deposit.net + balance.net, planTotal) : covered(deposit) + covered(balance)
  return sumMoney([contract, ...fees.map(covered)]) / expectedCost
}

/** Every payable of an item, in the order in which it is normally paid. */
export function payableLines(finance: ItemFinance): PayableLine[] {
  return [finance.deposit, finance.balance, ...finance.fees]
}

export function findLine(finance: ItemFinance, target: PaymentTarget): PayableLine | undefined {
  return payableLines(finance).find((line) => sameTarget(line.target, target))
}

// ---------------------------------------------------------------------------
// Payment stage and next step

/**
 * How far payment has come. Independent of lifecycle and of deadline urgency.
 */
export type PaymentStage =
  | 'NONE'
  | 'CANCELLED'
  | 'DEPOSIT_DUE'
  | 'DEPOSIT_PARTIAL'
  | 'UNCONFIRMED'
  | 'BALANCE_DUE'
  | 'BALANCE_PARTIAL'
  | 'FULL_DUE'
  | 'FULL_PARTIAL'
  | 'FEES_DUE'
  | 'SETTLED'

export function paymentStage(item: Item, finance: ItemFinance): PaymentStage {
  if (item.lifecycle === 'CANCELLED') return 'CANCELLED'
  if (!finance.collectible) return 'NONE'
  const { deposit, balance } = finance
  if (deposit.open !== null && deposit.open > 0) return deposit.net > 0 ? 'DEPOSIT_PARTIAL' : 'DEPOSIT_DUE'
  if (deposit.open === null || balance.open === null) return 'UNCONFIRMED'
  if (balance.open > 0) {
    const partial = balance.net > 0
    if (item.deposit === 0) return partial ? 'FULL_PARTIAL' : 'FULL_DUE'
    return partial ? 'BALANCE_PARTIAL' : 'BALANCE_DUE'
  }
  if (finance.fees.some((line) => line.open !== null && line.open > 0)) return 'FEES_DUE'
  return finance.settled ? 'SETTLED' : 'UNCONFIRMED'
}

export type NextStep =
  | { kind: 'PAY'; line: PayableLine; amount: Minor }
  /** An amount is unknown, so the next useful step is filling it in. */
  | { kind: 'CONFIRM_AMOUNT' }
  | { kind: 'CONFIRM_RECEIPT' }
  | { kind: 'NONE' }

/** The most useful action for a record: deposit, then balance, then fees, then receipt. */
export function nextStep(item: Item, finance: ItemFinance): NextStep {
  if (!finance.collectible) return { kind: 'NONE' }
  for (const line of payableLines(finance)) {
    if (line.open === null) return { kind: 'CONFIRM_AMOUNT' }
    if (line.open > 0) return { kind: 'PAY', line, amount: line.open }
  }
  return item.lifecycle === 'PLANNED' ? { kind: 'CONFIRM_RECEIPT' } : { kind: 'NONE' }
}
