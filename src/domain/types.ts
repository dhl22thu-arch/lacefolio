/**
 * Shared domain types. Nothing in `src/domain` may import Vue, Dexie or browser APIs.
 *
 * Every monetary amount is an integer in the currency's smallest unit:
 * fen for CNY, cents for USD and whole yen for JPY. `null` always means "not known yet",
 * which is deliberately different from `0`.
 */

export const CURRENCIES = ['CNY', 'JPY', 'USD'] as const
export type Currency = (typeof CURRENCIES)[number]

export const LIFECYCLES = ['WISHLIST', 'PLANNED', 'OWNED', 'CANCELLED'] as const
export type Lifecycle = (typeof LIFECYCLES)[number]

export const FEE_KINDS = ['SHIPPING', 'TAX', 'PROXY', 'OTHER'] as const
export type FeeKind = (typeof FEE_KINDS)[number]

/**
 * INCLUDED: already part of the quoted price, informational only.
 * BUNDLED: paid together with the balance, added once to the contractual balance.
 * SEPARATE: an independent payable with its own payments.
 */
export const FEE_MODES = ['INCLUDED', 'BUNDLED', 'SEPARATE'] as const
export type FeeMode = (typeof FEE_MODES)[number]

export const SALE_TYPES = [
  'PREORDER',
  'IN_STOCK',
  'MADE_TO_ORDER',
  'RERELEASE',
  'SECOND_HAND',
  'OTHER',
] as const
export type SaleType = (typeof SALE_TYPES)[number]

/**
 * Whether the design is announced to be sold again. "Not known yet" is deliberately different from
 * "no plans", and none of the values says anything about payments or ownership.
 */
export const RESTOCK_STATUSES = ['PLANNED', 'NOT_PLANNED', 'UNKNOWN'] as const
export type RestockStatus = (typeof RESTOCK_STATUSES)[number]

/** Integer amount in the smallest currency unit. */
export type Minor = number
/** Calendar date without a time, formatted as `YYYY-MM-DD`. */
export type LocalDate = string
/** Instant in ISO 8601 UTC format. */
export type Timestamp = string

export interface Fee {
  id: string
  kind: FeeKind
  /** Optional custom name, mostly useful for OTHER. */
  label: string
  mode: FeeMode
  amount: Minor | null
}

export type PaymentTarget =
  | { readonly kind: 'DEPOSIT' }
  | { readonly kind: 'BALANCE' }
  | { readonly kind: 'FEE'; readonly feeId: string }

export const ENTRY_TYPES = ['PAYMENT', 'REFUND'] as const
export type EntryType = (typeof ENTRY_TYPES)[number]

export interface LedgerEntry {
  id: string
  /** Identifies the user action that created the entry, so retries can never add it twice. */
  operationId: string
  target: PaymentTarget
  type: EntryType
  /** Always positive; `type` carries the direction. */
  amount: Minor
  /** The day the money actually moved. */
  date: LocalDate
  /** Required for refunds, `null` for payments. */
  originalPaymentId: string | null
  /** The voided entry this one corrects, if any. */
  replacesId: string | null
  /** True for the refund/payment pair created when an overpayment is moved to another payable. */
  reallocation: boolean
  note: string
  createdAt: Timestamp
  /** Voided entries stay in the history but no longer count. */
  voidedAt: Timestamp | null
}

export interface ReleaseDetails {
  saleType: SaleType | null
  /** Informational. Never turned into a payment deadline automatically. */
  releaseDate: LocalDate | null
}

/** One purchase (or wish). Buying the same design twice creates two items. */
export interface Item {
  id: string
  lifecycle: Lifecycle
  hasPaymentPlan: boolean

  name: string
  brand: string
  style: string
  color: string
  size: string
  tags: string[]
  photoIds: string[]

  currency: Currency
  /** Discounted product price (P). */
  price: Minor | null
  /** AGREED deposit (D). Never derived from what was actually paid. */
  deposit: Minor | null
  fees: Fee[]
  ledger: LedgerEntry[]

  /** Balance deadline, valid through the end of that day in `timeZone`. */
  deadline: LocalDate | null
  timeZone: string

  /** Wishlist reference only; never creates a price or a payment. */
  referencePrice: Minor | null
  release: ReleaseDetails
  channel: string
  /** Page of this one product. */
  url: string
  /** The store or seller, which is often not the brand. */
  shopName: string | null
  /** Home page of the store. */
  shopUrl: string | null
  restockStatus: RestockStatus
  notes: string

  receivedDate: LocalDate | null
  cancelledDate: LocalDate | null
  createdAt: Timestamp
  updatedAt: Timestamp

  /** Ledger revision at which this record last changed. Used for conflict checks and backup tracking. */
  revision: number
  /** Ledger revision at which this record first appeared on this device. */
  createdRevision: number
}

/** Metadata of a retained photo. The bytes live in separate stores. */
export interface PhotoMeta {
  id: string
  type: string
  width: number
  height: number
  byteSize: number
  sha256: string
  createdAt: Timestamp
  revision: number
}

export const DEPOSIT_TARGET: PaymentTarget = { kind: 'DEPOSIT' }
export const BALANCE_TARGET: PaymentTarget = { kind: 'BALANCE' }

export function feeTarget(feeId: string): PaymentTarget {
  return { kind: 'FEE', feeId }
}

/** Stable string form of a target, for comparisons and list keys. */
export function targetKey(target: PaymentTarget): string {
  return target.kind === 'FEE' ? `FEE:${target.feeId}` : target.kind
}

export function sameTarget(a: PaymentTarget, b: PaymentTarget): boolean {
  return targetKey(a) === targetKey(b)
}
