import { createEmptyItem } from '@/domain/item'
import { recordPayment, type OperationContext } from '@/domain/ledger'
import {
  BALANCE_TARGET,
  DEPOSIT_TARGET,
  type Fee,
  type FeeMode,
  type Item,
  type LocalDate,
  type Minor,
  type PaymentTarget,
} from '@/domain/types'

/** Fictional fixtures only. */

export const NOW = '2026-12-23T04:00:00.000Z'
export const TODAY: LocalDate = '2026-12-23'

let counter = 0

export function nextId(prefix = 'id'): string {
  counter += 1
  return `${prefix}-${counter}`
}

export function context(overrides: Partial<OperationContext> = {}): OperationContext {
  return { operationId: nextId('op'), now: NOW, today: TODAY, createId: () => nextId('entry'), ...overrides }
}

/** Amounts in tests read like the specification: 1000 means 1000.00 yuan. */
export function yuan(amount: number): Minor {
  return Math.round(amount * 100)
}

export function makeItem(overrides: Partial<Item> = {}): Item {
  return {
    ...createEmptyItem({ id: nextId('item'), currency: 'CNY', timeZone: 'Asia/Shanghai', now: NOW }),
    lifecycle: 'PLANNED',
    hasPaymentPlan: true,
    name: '月光花园连衣裙',
    price: yuan(1000),
    deposit: yuan(300),
    ...overrides,
  }
}

export function makeFee(mode: FeeMode, amount: Minor | null, overrides: Partial<Fee> = {}): Fee {
  return { id: nextId('fee'), kind: 'SHIPPING', label: '', mode, amount, ...overrides }
}

export function pay(item: Item, target: PaymentTarget, amount: Minor, date: LocalDate = TODAY): Item {
  return recordPayment(item, { target, amount, date, note: '' }, context())
}

export const payDeposit = (item: Item, amount: Minor, date?: LocalDate) => pay(item, DEPOSIT_TARGET, amount, date)
export const payBalance = (item: Item, amount: Minor, date?: LocalDate) => pay(item, BALANCE_TARGET, amount, date)
