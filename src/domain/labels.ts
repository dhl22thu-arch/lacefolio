import type { ItemFinance, PaymentStage } from './finance'
import type { ItemForm } from './form'
import type { ImpactKey } from './item'
import type { ShopDestination } from './links'
import type { Urgency, UrgencyLevel } from './urgency'
import type {
  Currency,
  Fee,
  FeeKind,
  FeeMode,
  Item,
  Lifecycle,
  PaymentTarget,
  RestockStatus,
  SaleType,
} from './types'

/** Every Chinese label that describes domain state lives here, so screens cannot disagree. */

export const CURRENCY_LABELS: Record<Currency, string> = { CNY: '人民币', JPY: '日元', USD: '美元' }

export const LIFECYCLE_LABELS: Record<Lifecycle, string> = {
  WISHLIST: '心愿',
  PLANNED: '计划中',
  OWNED: '已入衣橱',
  CANCELLED: '已取消',
}

export const FEE_KIND_LABELS: Record<FeeKind, string> = {
  SHIPPING: '运费',
  TAX: '税费',
  PROXY: '代购费',
  OTHER: '其他费用',
}

export const FEE_MODE_LABELS: Record<FeeMode, string> = {
  INCLUDED: '报价已含',
  BUNDLED: '随尾款支付',
  SEPARATE: '单独支付',
}

export const SALE_TYPE_LABELS: Record<SaleType, string> = {
  PREORDER: '预约',
  IN_STOCK: '现货',
  MADE_TO_ORDER: '受注',
  RERELEASE: '再贩',
  SECOND_HAND: '二手',
  OTHER: '其他',
}

export const RESTOCK_LABELS: Record<RestockStatus, string> = {
  PLANNED: '有再贩计划',
  NOT_PLANNED: '暂无再贩计划',
  UNKNOWN: '尚未公布',
}

/** For narrow places: the choice in forms and the badge in the wishlist. */
export const RESTOCK_SHORT_LABELS: Record<RestockStatus, string> = {
  PLANNED: '有再贩',
  NOT_PLANNED: '暂无再贩',
  UNKNOWN: '尚未公布',
}

export const SHOP_LINK_LABELS: Record<ShopDestination, string> = {
  TAOBAO: '前往淘宝店铺',
  TMALL: '前往天猫店铺',
  WEBSITE: '访问店铺网站',
}

export const STAGE_LABELS: Record<PaymentStage, string> = {
  NONE: '无付款计划',
  CANCELLED: '已取消',
  DEPOSIT_DUE: '待付定金',
  DEPOSIT_PARTIAL: '定金未付齐',
  UNCONFIRMED: '金额待确认',
  BALANCE_DUE: '待补尾款',
  BALANCE_PARTIAL: '尾款未付齐',
  FULL_DUE: '待付全款',
  FULL_PARTIAL: '全款未付齐',
  FEES_DUE: '费用待付',
  SETTLED: '已付清',
}

export const URGENCY_LABELS: Record<UrgencyLevel, string> = {
  INACTIVE: '无待付',
  CLEAR: '尾款已清',
  UNSCHEDULED: '未定截止日',
  NORMAL: '正常',
  UPCOMING: '即将到期',
  TODAY: '今日截止',
  OVERDUE: '已逾期',
  VERIFY: '核实金额',
}

export const IMPACT_LABELS: Record<ImpactKey, string> = {
  planTotal: '计划总价',
  contractBalance: '应付尾款',
  balanceOpen: '待补尾款',
  outstanding: '全部待付',
  excess: '多付金额',
  netPaid: '已付净额',
}

/** Field names for the message after a conflict between two tabs. */
export const FORM_FIELD_LABELS: Record<keyof ItemForm, string> = {
  name: '裙名',
  currency: '币种',
  priceText: '商品总价',
  priceUnknown: '价格待公布',
  depositChoice: '定金方式',
  depositText: '定金',
  deadline: '尾款截止日',
  depositPaid: '定金已支付',
  depositPaidText: '实付定金',
  depositPaidDate: '付款日期',
  photoIds: '照片',
  brand: '品牌',
  style: '款式',
  color: '颜色',
  size: '尺码',
  tags: '标签',
  fees: '其他费用',
  timeZone: '截止时区',
  channel: '购买渠道',
  url: '来源链接',
  shopName: '店家名称',
  shopUrl: '店家链接',
  restockStatus: '再贩计划',
  notes: '备注',
  saleType: '发售方式',
  releaseDate: '发售日期',
  referencePriceText: '参考价',
  receivedDate: '收货日期',
  trackPayments: '记录付款计划',
}

/** Shown wherever an amount depends on something the user has not filled in yet. */
export const UNKNOWN_AMOUNT = '待确认'

export function countdownText(urgency: Urgency): string {
  const days = urgency.daysLeft ?? 0
  switch (urgency.level) {
    case 'OVERDUE':
      return `已逾期 ${-days} 天`
    case 'VERIFY':
      return `已过截止日 ${-days} 天`
    case 'TODAY':
      return '今日截止'
    case 'UPCOMING':
    case 'NORMAL':
      return `还有 ${days} 天`
    default:
      return URGENCY_LABELS[urgency.level]
  }
}

export function feeName(fee: Fee): string {
  return fee.label.trim() || FEE_KIND_LABELS[fee.kind]
}

/** With no deposit agreed, the balance is simply the full amount. */
export function balanceName(item: Pick<Item, 'deposit'>): string {
  return item.deposit === 0 ? '全款' : '尾款'
}

export function openBalanceLabel(item: Pick<Item, 'deposit'>): string {
  return item.deposit === 0 ? '待付全款' : '待补尾款'
}

export function targetName(item: Pick<Item, 'deposit' | 'fees'>, target: PaymentTarget): string {
  if (target.kind === 'DEPOSIT') return '定金'
  if (target.kind === 'BALANCE') return balanceName(item)
  const fee = item.fees.find((candidate) => candidate.id === target.feeId)
  return fee ? feeName(fee) : '费用'
}

/** "尾款已付清" versus "无需补尾款": a zero balance was never owed in the first place. */
export function clearBalanceText(finance: ItemFinance): string {
  return finance.contractBalance === 0 ? '无需补尾款' : '尾款已付清'
}

/** Brand, style, color and size on one line. */
export function variantText(item: Pick<Item, 'style' | 'color' | 'size'>): string {
  return [item.style, item.color, item.size].filter((part) => part.trim() !== '').join(' · ')
}
