import { monthOf } from './dates'
import { computeFinance, nextStep, paymentStage, type ItemFinance, type NextStep, type PaymentStage } from './finance'
import { addToTotals, type CurrencyTotals } from './money'
import { CURRENCIES, type Currency, type Item, type LocalDate, type Minor, type RestockStatus } from './types'
import { computeUrgency, type Urgency } from './urgency'

/** An item with everything derived from it. Screens read these values instead of recomputing them. */
export interface ItemView {
  item: Item
  finance: ItemFinance
  urgency: Urgency
  stage: PaymentStage
  next: NextStep
}

export function buildView(item: Item, now: Date): ItemView {
  const finance = computeFinance(item)
  return {
    item,
    finance,
    urgency: computeUrgency(item, finance, now),
    stage: paymentStage(item, finance),
    next: nextStep(item, finance),
  }
}

/** Something is still owed or still unknown. */
export function isOpen(view: ItemView): boolean {
  return view.finance.collectible && !view.finance.settled
}

/** Everything the plan tab is responsible for, including settled and cancelled orders. */
export function isPlanRecord(view: ItemView): boolean {
  return view.item.hasPaymentPlan && view.item.lifecycle !== 'WISHLIST'
}

// ---------------------------------------------------------------------------
// Summary totals

export type MetricKey = 'MONTH_DUE' | 'OVERDUE' | 'DEPOSIT_PAID' | 'BALANCE_PAID'

export interface Contribution {
  view: ItemView
  amount: Minor
}

export interface Metric {
  key: MetricKey
  /** The exact records behind the total. */
  contributions: Contribution[]
  totals: CurrencyTotals
  /** Records that belong here but cannot be counted because an amount is unknown. */
  unknown: ItemView[]
}

/**
 * MONTH_DUE: open balances whose deadline falls in the current month, overdue ones included.
 * OVERDUE: every overdue balance, whatever the month. It overlaps with MONTH_DUE on purpose,
 *          so the two must never be added together.
 * DEPOSIT_PAID / BALANCE_PAID: lifetime net payments, including money kept on cancelled orders.
 *
 * "Current month" is evaluated in each seller's time zone, like the deadline itself.
 */
export function computeMetrics(views: ItemView[]): Record<MetricKey, Metric> {
  const metrics: Record<MetricKey, Metric> = {
    MONTH_DUE: emptyMetric('MONTH_DUE'),
    OVERDUE: emptyMetric('OVERDUE'),
    DEPOSIT_PAID: emptyMetric('DEPOSIT_PAID'),
    BALANCE_PAID: emptyMetric('BALANCE_PAID'),
  }
  const add = (key: MetricKey, view: ItemView, amount: Minor) => {
    if (amount === 0) return
    metrics[key].contributions.push({ view, amount })
    addToTotals(metrics[key].totals, view.item.currency, amount)
  }

  for (const view of views) {
    const { item, finance, urgency } = view
    const { open } = finance.balance
    if (finance.collectible && item.deadline !== null && monthOf(item.deadline) === monthOf(urgency.today)) {
      if (open === null) metrics.MONTH_DUE.unknown.push(view)
      else add('MONTH_DUE', view, open)
    }
    if (urgency.level === 'OVERDUE') add('OVERDUE', view, open ?? 0)
    if (urgency.level === 'VERIFY') metrics.OVERDUE.unknown.push(view)
    add('DEPOSIT_PAID', view, finance.deposit.net)
    add('BALANCE_PAID', view, finance.balance.net)
  }
  return metrics
}

function emptyMetric(key: MetricKey): Metric {
  return { key, contributions: [], totals: {}, unknown: [] }
}

/** Currencies present in a set of totals, in display order. */
export function totalsEntries(totals: CurrencyTotals): { currency: Currency; amount: Minor }[] {
  return CURRENCIES.flatMap((currency) => {
    const amount = totals[currency]
    return amount === undefined ? [] : [{ currency, amount }]
  })
}

export interface MissingInfo {
  price: ItemView[]
  deadline: ItemView[]
}

/** Open plans that still need a price, and open balances that still need a deadline. */
export function missingInfo(views: ItemView[]): MissingInfo {
  const open = views.filter(isOpen)
  return {
    price: open.filter((view) => view.item.price === null),
    deadline: open.filter((view) => view.urgency.level === 'UNSCHEDULED'),
  }
}

// ---------------------------------------------------------------------------
// Plan list and timeline

export type PlanBucket =
  | 'OVERDUE'
  | 'VERIFY'
  | 'TODAY'
  | 'WEEK'
  | 'LATER'
  | 'UNSCHEDULED'
  /** The balance is clear, but a deposit or a separate fee is still unpaid. */
  | 'OTHER_DUE'
  | 'SETTLED'
  | 'CANCELLED'

export function bucketOf(view: ItemView): PlanBucket {
  if (view.item.lifecycle === 'CANCELLED') return 'CANCELLED'
  if (!isOpen(view)) return 'SETTLED'
  switch (view.urgency.level) {
    case 'OVERDUE':
    case 'VERIFY':
    case 'TODAY':
    case 'UNSCHEDULED':
      return view.urgency.level
    case 'UPCOMING':
      return 'WEEK'
    case 'NORMAL':
      return 'LATER'
    default:
      return 'OTHER_DUE'
  }
}

export const BUCKET_LABELS: Record<PlanBucket, string> = {
  OVERDUE: '已逾期',
  VERIFY: '需要核实金额',
  TODAY: '今天',
  WEEK: '未来 7 天',
  LATER: '更晚',
  UNSCHEDULED: '未定截止日',
  OTHER_DUE: '其他待付款项',
  SETTLED: '已付清',
  CANCELLED: '已取消',
}

export const STATUS_FILTERS = [
  'OVERDUE',
  'VERIFY',
  'TODAY',
  'UPCOMING',
  'NORMAL',
  'UNSCHEDULED',
  'UNCONFIRMED',
  'OTHER_DUE',
  'SETTLED',
  'CANCELLED',
] as const
export type StatusFilter = (typeof STATUS_FILTERS)[number]

export const STATUS_FILTER_LABELS: Record<StatusFilter, string> = {
  OVERDUE: '已逾期',
  VERIFY: '核实金额',
  TODAY: '今日截止',
  UPCOMING: '即将到期',
  NORMAL: '正常',
  UNSCHEDULED: '未定截止日',
  UNCONFIRMED: '金额待确认',
  OTHER_DUE: '其他待付',
  SETTLED: '已付清',
  CANCELLED: '已取消',
}

export interface PlanFilter {
  query: string
  brand: string | null
  currency: Currency | null
  status: StatusFilter | null
}

export const EMPTY_PLAN_FILTER: PlanFilter = { query: '', brand: null, currency: null, status: null }

function matchesStatus(view: ItemView, status: StatusFilter): boolean {
  switch (status) {
    case 'UPCOMING':
      return bucketOf(view) === 'WEEK'
    case 'NORMAL':
      return bucketOf(view) === 'LATER'
    case 'UNCONFIRMED':
      return isOpen(view) && view.finance.outstanding === null
    default:
      return bucketOf(view) === status
  }
}

export function filterPlans(views: ItemView[], filter: PlanFilter): ItemView[] {
  return views.filter(
    (view) =>
      isPlanRecord(view) &&
      matchesQuery(view.item, filter.query) &&
      (filter.brand === null || view.item.brand === filter.brand) &&
      (filter.currency === null || view.item.currency === filter.currency) &&
      (filter.status === null || matchesStatus(view, filter.status)),
  )
}

export const PLAN_SORTS = ['DEADLINE', 'AMOUNT', 'BRAND', 'CREATED'] as const
export type PlanSort = (typeof PLAN_SORTS)[number]

export const PLAN_SORT_LABELS: Record<PlanSort, string> = {
  DEADLINE: '截止日',
  AMOUNT: '待补金额',
  BRAND: '品牌',
  CREATED: '添加时间',
}

export interface PlanSection {
  key: string
  title: string
  tone: 'danger' | 'plain'
  views: ItemView[]
  /** Finished groups start folded so that open payments stay in view. */
  collapsible: boolean
}

const collator = new Intl.Collator('zh-CN', { numeric: true })

function byCreated(a: ItemView, b: ItemView): number {
  return b.item.createdAt.localeCompare(a.item.createdAt) || a.item.id.localeCompare(b.item.id)
}

function byDeadline(a: ItemView, b: ItemView): number {
  const left = a.item.deadline
  const right = b.item.deadline
  if (left !== right) {
    if (left === null) return 1
    if (right === null) return -1
    return left < right ? -1 : 1
  }
  return byCreated(a, b)
}

/** Largest open balance first; unknown amounts go last instead of being treated as zero. */
function byAmount(a: ItemView, b: ItemView): number {
  const left = a.finance.balance.open
  const right = b.finance.balance.open
  if (left !== right) {
    if (left === null) return 1
    if (right === null) return -1
    return right - left
  }
  return b.finance.outstandingKnown - a.finance.outstandingKnown || byDeadline(a, b)
}

export function planSections(views: ItemView[], sort: PlanSort): PlanSection[] {
  const inBucket = (...buckets: PlanBucket[]) => views.filter((view) => buckets.includes(bucketOf(view)))
  const section = (
    key: string,
    title: string,
    members: ItemView[],
    options: Partial<PlanSection> = {},
  ): PlanSection => ({ key, title, tone: 'plain', views: members, collapsible: false, ...options })

  const open = views.filter(isOpen)
  const sections: PlanSection[] = []
  switch (sort) {
    case 'DEADLINE':
      sections.push(
        section('overdue', BUCKET_LABELS.OVERDUE, inBucket('OVERDUE').sort(byDeadline), { tone: 'danger' }),
        section('verify', BUCKET_LABELS.VERIFY, inBucket('VERIFY').sort(byDeadline), { tone: 'danger' }),
        section('dated', '接下来', inBucket('TODAY', 'WEEK', 'LATER').sort(byDeadline)),
        section('undated', BUCKET_LABELS.UNSCHEDULED, inBucket('UNSCHEDULED').sort(byCreated)),
        section('other', BUCKET_LABELS.OTHER_DUE, inBucket('OTHER_DUE').sort(byDeadline)),
      )
      break
    case 'AMOUNT':
      for (const currency of CURRENCIES) {
        const members = open.filter((view) => view.item.currency === currency).sort(byAmount)
        sections.push(section(`currency-${currency}`, currency, members))
      }
      break
    case 'BRAND':
      for (const brand of distinctBrands(open)) {
        const members = open.filter((view) => view.item.brand === brand).sort(byDeadline)
        sections.push(section(`brand-${brand}`, brand, members))
      }
      sections.push(section('brand-none', '未填写品牌', open.filter((view) => view.item.brand === '').sort(byDeadline)))
      break
    case 'CREATED':
      sections.push(section('created', '进行中', open.slice().sort(byCreated)))
      break
  }
  sections.push(
    section('settled', BUCKET_LABELS.SETTLED, inBucket('SETTLED').sort(byCreated), { collapsible: true }),
    section('cancelled', BUCKET_LABELS.CANCELLED, inBucket('CANCELLED').sort(byCreated), { collapsible: true }),
  )
  return sections.filter((candidate) => candidate.views.length > 0)
}

export interface TimelineDay {
  date: LocalDate | null
  views: ItemView[]
}

export interface TimelineGroup {
  bucket: PlanBucket
  title: string
  days: TimelineDay[]
}

const TIMELINE_BUCKETS: PlanBucket[] = ['OVERDUE', 'VERIFY', 'TODAY', 'WEEK', 'LATER', 'UNSCHEDULED', 'OTHER_DUE']

/** Open plans grouped by urgency, then by deadline day. */
export function planTimeline(views: ItemView[]): TimelineGroup[] {
  return TIMELINE_BUCKETS.flatMap((bucket) => {
    const members = views.filter((view) => bucketOf(view) === bucket).sort(byDeadline)
    if (members.length === 0) return []
    const undated = bucket === 'UNSCHEDULED' || bucket === 'OTHER_DUE'
    const days: TimelineDay[] = []
    for (const view of members) {
      const date = undated ? null : view.item.deadline
      const last = days.at(-1)
      if (last && last.date === date) last.views.push(view)
      else days.push({ date, views: [view] })
    }
    return [{ bucket, title: BUCKET_LABELS[bucket], days }]
  })
}

// ---------------------------------------------------------------------------
// Wishlist and wardrobe

export interface WardrobeSummary {
  count: number
  /** Expected purchase cost (price and fees) of the owned items whose cost is known. */
  totals: CurrencyTotals
  unknownCount: number
}

export function wardrobeSummary(views: ItemView[]): WardrobeSummary {
  const summary: WardrobeSummary = { count: 0, totals: {}, unknownCount: 0 }
  for (const { item, finance } of views) {
    if (item.lifecycle !== 'OWNED') continue
    summary.count += 1
    if (finance.expectedCost === null) summary.unknownCount += 1
    else addToTotals(summary.totals, item.currency, finance.expectedCost)
  }
  return summary
}

export interface GalleryFilter {
  query: string
  brand: string | null
  tag: string | null
  restock: RestockStatus | null
}

export function filterGallery(views: ItemView[], filter: GalleryFilter): ItemView[] {
  return views
    .filter(
      ({ item }) =>
        matchesQuery(item, filter.query) &&
        (filter.brand === null || item.brand === filter.brand) &&
        (filter.tag === null || item.tags.includes(filter.tag)) &&
        (filter.restock === null || item.restockStatus === filter.restock),
    )
    .sort(byCreated)
}

export function distinctBrands(views: ItemView[]): string[] {
  return distinct(views.map((view) => view.item.brand))
}

export function distinctTags(views: ItemView[]): string[] {
  return distinct(views.flatMap((view) => view.item.tags))
}

/**
 * Shop names to suggest while typing. Spellings that differ only in case, width or spaces are the
 * same shop; the one from the record that was edited last is offered.
 */
export function distinctShopNames(views: ItemView[]): string[] {
  const names = new Map<string, string>()
  const byEdit = views.map((view) => view.item).sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
  for (const { shopName } of byEdit) {
    if (shopName !== null) names.set(withoutSpaces(normalizeText(shopName)), shopName)
  }
  return distinct([...names.values()])
}

function distinct(values: string[]): string[] {
  return [...new Set(values.filter((value) => value !== ''))].sort(collator.compare)
}

function normalizeText(text: string): string {
  return text.normalize('NFKC').toLowerCase()
}

function withoutSpaces(text: string): string {
  return text.replace(/\s+/g, '')
}

/** Every word of the query has to appear somewhere in the record's descriptive text. */
export function matchesQuery(item: Item, query: string): boolean {
  const words = normalizeText(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const names = [item.name, item.brand, item.shopName ?? '']
  const text = normalizeText(
    [...names, item.style, item.color, item.size, item.channel, item.notes, ...item.tags].join('\n'),
  )
  // Names mix scripts, and whether there is a space between "Pretty" and "上海店" is hard to remember.
  const compactNames = names.map((name) => withoutSpaces(normalizeText(name)))
  return words.every((word) => text.includes(word) || compactNames.some((name) => name.includes(word)))
}
