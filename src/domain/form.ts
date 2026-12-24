import { isValidLocalDate } from './dates'
import { DOMAIN_MESSAGES } from './errors'
import { computeFinance, type ItemFinance } from './finance'
import { LIMITS } from './item'
import { normalizeUrl, readShopLink } from './links'
import { moneyErrorMessage, parseMoney, toDecimalText } from './money'
import type { Currency, Fee, FeeKind, FeeMode, Item, LocalDate, Minor, RestockStatus, SaleType } from './types'

/**
 * The editable, text-based state of a record and its conversion to typed values.
 * Keeping it pure lets the live balance, validation and drafts share one implementation.
 */

/** What the record will be once it is saved. */
export type FormKind = 'PLAN' | 'WISH' | 'WARDROBE'

/** Unknown and zero are separate, explicit choices. */
export type DepositChoice = 'AMOUNT' | 'NONE' | 'UNKNOWN'

export interface FeeForm {
  id: string
  kind: FeeKind
  label: string
  mode: FeeMode
  amountText: string
  amountUnknown: boolean
}

export interface ItemForm {
  name: string
  currency: Currency
  priceText: string
  priceUnknown: boolean
  depositChoice: DepositChoice
  depositText: string
  deadline: string

  depositPaid: boolean
  depositPaidText: string
  depositPaidDate: string

  photoIds: string[]
  brand: string
  style: string
  color: string
  size: string
  tags: string[]
  fees: FeeForm[]
  timeZone: string
  channel: string
  url: string
  shopName: string
  /** As typed or pasted; may be a whole sharing message until it is saved. */
  shopUrl: string
  restockStatus: RestockStatus
  notes: string
  saleType: SaleType | ''
  releaseDate: string
  referencePriceText: string
  receivedDate: string
  /** Wardrobe entries only: whether payments are tracked for a dress that is already here. */
  trackPayments: boolean
}

export type FormErrors = Partial<Record<string, string>>

/** Typed values ready to be merged into an item. */
export type ItemValues = Pick<
  Item,
  | 'name'
  | 'currency'
  | 'price'
  | 'deposit'
  | 'deadline'
  | 'photoIds'
  | 'brand'
  | 'style'
  | 'color'
  | 'size'
  | 'tags'
  | 'fees'
  | 'timeZone'
  | 'channel'
  | 'url'
  | 'shopName'
  | 'shopUrl'
  | 'restockStatus'
  | 'notes'
  | 'release'
  | 'referencePrice'
  | 'receivedDate'
>

export interface DepositPaymentValues {
  amount: Minor
  date: LocalDate
}

export type ParsedForm =
  | { ok: true; values: ItemValues; depositPayment: DepositPaymentValues | null }
  | { ok: false; errors: FormErrors }

function amountText(amount: Minor | null, currency: Currency): string {
  return amount === null ? '' : toDecimalText(amount, currency, true)
}

export function formFromItem(item: Item, today: LocalDate): ItemForm {
  const hasTerms = item.hasPaymentPlan
  return {
    name: item.name,
    currency: item.currency,
    priceText: amountText(item.price, item.currency),
    priceUnknown: hasTerms && item.price === null,
    depositChoice: !hasTerms || (item.deposit !== null && item.deposit > 0) ? 'AMOUNT' : item.deposit === 0 ? 'NONE' : 'UNKNOWN',
    depositText: item.deposit === 0 ? '' : amountText(item.deposit, item.currency),
    deadline: item.deadline ?? '',
    depositPaid: false,
    depositPaidText: '',
    depositPaidDate: today,
    photoIds: [...item.photoIds],
    brand: item.brand,
    style: item.style,
    color: item.color,
    size: item.size,
    tags: [...item.tags],
    fees: item.fees.map((fee) => ({
      id: fee.id,
      kind: fee.kind,
      label: fee.label,
      mode: fee.mode,
      amountText: amountText(fee.amount, item.currency),
      amountUnknown: fee.amount === null,
    })),
    timeZone: item.timeZone,
    channel: item.channel,
    url: item.url,
    shopName: item.shopName ?? '',
    shopUrl: item.shopUrl ?? '',
    restockStatus: item.restockStatus,
    notes: item.notes,
    saleType: item.release.saleType ?? '',
    releaseDate: item.release.releaseDate ?? '',
    referencePriceText: amountText(item.referencePrice, item.currency),
    receivedDate: item.receivedDate ?? '',
    trackPayments: item.hasPaymentPlan,
  }
}

/** Whether the form describes something with agreed payment terms. */
export function hasPaymentTerms(form: ItemForm, kind: FormKind): boolean {
  return kind === 'PLAN' || (kind === 'WARDROBE' && form.trackPayments)
}

export function parseItemForm(form: ItemForm, kind: FormKind, today: LocalDate): ParsedForm {
  const errors: FormErrors = {}
  const { currency } = form
  const terms = hasPaymentTerms(form, kind)

  /** Reads an amount and files the message under `field` when it cannot be used. */
  const readAmount = (field: string, text: string, emptyMessage: string | null): Minor | null => {
    const result = parseMoney(text, currency)
    if (result.ok) return result.value
    if (result.error === 'EMPTY') {
      if (emptyMessage !== null) errors[field] = emptyMessage
      return null
    }
    errors[field] = moneyErrorMessage(result.error, currency)
    return null
  }
  const readDate = (field: string, text: string): LocalDate | null => {
    if (text === '') return null
    if (isValidLocalDate(text)) return text
    errors[field] = DOMAIN_MESSAGES.INVALID_DATE
    return null
  }
  const readText = (field: string, text: string, limit: number): string => {
    const trimmed = text.trim()
    if (trimmed.length > limit) errors[field] = `最多 ${limit} 个字`
    return trimmed
  }

  const name = readText('name', form.name, LIMITS.name)
  if (name === '') errors.name = DOMAIN_MESSAGES.NAME_REQUIRED

  let price: Minor | null = null
  let deposit: Minor | null = null
  let fees: Fee[] = []
  let deadline: LocalDate | null = null
  let depositPayment: DepositPaymentValues | null = null

  if (terms) {
    if (!form.priceUnknown) price = readAmount('price', form.priceText, '请填写商品总价，或选择“价格待公布”')
    if (form.depositChoice === 'NONE') deposit = 0
    if (form.depositChoice === 'AMOUNT') {
      deposit = readAmount('deposit', form.depositText, '请填写定金，或选择“无定金”“待确认”')
    }
    if (price !== null && deposit !== null && deposit > price) errors.deposit = DOMAIN_MESSAGES.DEPOSIT_EXCEEDS_PRICE
    deadline = readDate('deadline', form.deadline)
    fees = form.fees.map((fee) => ({
      id: fee.id,
      kind: fee.kind,
      label: readText(`fee-${fee.id}`, fee.label, LIMITS.shortText),
      mode: fee.mode,
      amount: fee.amountUnknown ? null : readAmount(`fee-${fee.id}`, fee.amountText, '请填写金额，或选择“待确认”'),
    }))
    if (form.depositPaid && form.depositChoice !== 'NONE') {
      const amount = readAmount('depositPaid', form.depositPaidText, '请填写实际支付的定金')
      if (amount === 0) errors.depositPaid = DOMAIN_MESSAGES.AMOUNT_NOT_POSITIVE
      const date = readDate('depositPaidDate', form.depositPaidDate)
      if (date === null) errors.depositPaidDate ??= '请选择付款日期'
      else if (date > today) errors.depositPaidDate = DOMAIN_MESSAGES.FUTURE_DATE
      if (amount && date) depositPayment = { amount, date }
    }
  } else if (kind === 'WARDROBE') {
    // Without a plan the price is optional: an empty field simply means "not recorded".
    price = readAmount('price', form.priceText, null)
  }

  const url = normalizeUrl(form.url)
  if (url === null) errors.url = '链接格式不正确，请粘贴以 http 或 https 开头的网址'
  else if (url.length > LIMITS.url) errors.url = '链接太长了'
  const shopLink = readShopLink(form.shopUrl)
  const shopLinkError = shopLinkMessage(form.shopUrl)
  if (shopLinkError !== null) errors.shopUrl = shopLinkError

  const values: ItemValues = {
    name,
    currency,
    price,
    deposit,
    deadline,
    fees,
    photoIds: form.photoIds,
    brand: readText('brand', form.brand, LIMITS.shortText),
    style: readText('style', form.style, LIMITS.shortText),
    color: readText('color', form.color, LIMITS.shortText),
    size: readText('size', form.size, LIMITS.shortText),
    tags: normalizeTags(form.tags),
    timeZone: form.timeZone,
    channel: readText('channel', form.channel, LIMITS.shortText),
    url: url ?? '',
    shopName: readText('shopName', form.shopName, LIMITS.shortText) || null,
    shopUrl: shopLink.kind === 'LINK' ? shopLink.url : null,
    restockStatus: form.restockStatus,
    notes: readText('notes', form.notes, LIMITS.notes),
    release: { saleType: form.saleType || null, releaseDate: readDate('releaseDate', form.releaseDate) },
    // Only wishes show this field; other kinds keep the stored value (see applyValues).
    referencePrice: kind === 'WISH' ? readAmount('referencePrice', form.referencePriceText, null) : null,
    receivedDate: kind === 'WARDROBE' ? readDate('receivedDate', form.receivedDate) : null,
  }
  if (values.receivedDate !== null && values.receivedDate > today) errors.receivedDate = DOMAIN_MESSAGES.FUTURE_DATE

  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, values, depositPayment }
}

/** Merges parsed values into an item. The id, history and timestamps are never touched. */
export function applyValues(base: Item, values: ItemValues, form: ItemForm, kind: FormKind): Item {
  const lifecycle = base.lifecycle === 'CANCELLED' ? 'CANCELLED' : lifecycleFor(base, kind)
  return {
    ...base,
    ...values,
    receivedDate: kind === 'WARDROBE' ? values.receivedDate : base.receivedDate,
    referencePrice: kind === 'WISH' ? values.referencePrice : keptReferencePrice(base, values),
    lifecycle,
    hasPaymentPlan: hasPaymentTerms(form, kind),
  }
}

/** A reference price is meaningless once the record uses another currency. */
function keptReferencePrice(base: Item, values: ItemValues): Minor | null {
  return base.currency === values.currency ? base.referencePrice : null
}

function lifecycleFor(base: Item, kind: FormKind): Item['lifecycle'] {
  if (kind === 'WISH') return 'WISHLIST'
  if (kind === 'WARDROBE') return 'OWNED'
  return base.lifecycle === 'OWNED' ? 'OWNED' : 'PLANNED'
}

/**
 * Finance of the values typed so far, for the live balance.
 * Anything missing or invalid counts as unknown instead of as zero.
 */
export function previewFinance(base: Item, form: ItemForm, kind: FormKind): ItemFinance {
  const read = (text: string): Minor | null => {
    const result = parseMoney(text, form.currency)
    return result.ok ? result.value : null
  }
  const deposit =
    form.depositChoice === 'NONE' ? 0 : form.depositChoice === 'UNKNOWN' ? null : read(form.depositText)
  const price = form.priceUnknown ? null : read(form.priceText)
  // A deposit above the price is a mistake to fix, not a negative balance to display.
  const consistent = price === null || deposit === null || deposit <= price
  return computeFinance({
    ...base,
    lifecycle: lifecycleFor(base, kind),
    hasPaymentPlan: hasPaymentTerms(form, kind),
    currency: form.currency,
    price,
    deposit: consistent ? deposit : null,
    fees: form.fees.map((fee) => ({
      id: fee.id,
      kind: fee.kind,
      label: fee.label,
      mode: fee.mode,
      amount: fee.amountUnknown ? null : read(fee.amountText),
    })),
  })
}

/** Trims tags, drops a leading "#", and removes duplicates while keeping the order. */
export function normalizeTags(tags: string[]): string[] {
  const cleaned = tags
    .flatMap((tag) => tag.split(/[,，、\n]/))
    .map((tag) => tag.trim().replace(/^[#＃]+/, '').trim().slice(0, LIMITS.tag))
    .filter((tag) => tag !== '')
  return [...new Set(cleaned)].slice(0, LIMITS.tags)
}

/** Why the text in the shop link field cannot be saved as it is, or `null` when it can. */
export function shopLinkMessage(input: string): string | null {
  const link = readShopLink(input)
  switch (link.kind) {
    case 'EMPTY':
      return null
    case 'LINK':
      return link.url.length > LIMITS.url ? '链接太长了' : null
    case 'CHOICE':
      return '找到多个网址，请选择其中一个'
    case 'UNSAFE':
      return '为了安全，只能保存 https:// 或 http:// 网址'
    case 'INVALID':
      return '没有找到有效网址，请粘贴以 https:// 开头的链接'
  }
}

// ---------------------------------------------------------------------------
// Conflicts between two tabs

export interface MergeResult {
  form: ItemForm
  /** Fields that both sides changed to different values. The user's own input wins. */
  conflicts: (keyof ItemForm)[]
}

/**
 * Three-way merge after a revision conflict: fields the user did not touch follow the latest
 * record, and everything the user typed is kept.
 */
export function mergeForms(base: ItemForm, mine: ItemForm, theirs: ItemForm): MergeResult {
  const form: ItemForm = { ...mine }
  const conflicts: (keyof ItemForm)[] = []
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
  for (const key of Object.keys(mine) as (keyof ItemForm)[]) {
    if (same(mine[key], base[key])) Object.assign(form, { [key]: theirs[key] })
    else if (!same(theirs[key], base[key]) && !same(theirs[key], mine[key])) conflicts.push(key)
  }
  return { form, conflicts }
}
