import { formatTimestamp } from '@/domain/dates'
import {
  CURRENCY_LABELS,
  feeName,
  FEE_MODE_LABELS,
  LIFECYCLE_LABELS,
  RESTOCK_LABELS,
  STAGE_LABELS,
  targetName,
  UNKNOWN_AMOUNT,
  URGENCY_LABELS,
} from '@/domain/labels'
import { toDecimalText } from '@/domain/money'
import type { ItemView } from '@/domain/selectors'
import type { Currency, Minor } from '@/domain/types'

/**
 * Readable reports for spreadsheets. They use the same calculated values as the screens and are
 * intentionally not a restore format.
 */

/** The byte order mark makes Excel read Chinese text as UTF-8. */
const BYTE_ORDER_MARK = '\uFEFF'

function toCsv(rows: string[][]): string {
  return BYTE_ORDER_MARK + rows.map((row) => row.map(toCell).join(',')).join('\r\n') + '\r\n'
}

function toCell(value: string): string {
  // Spreadsheets run text that starts like a formula, so it is prefixed. Plain numbers stay numbers.
  const safe = /^[=+\-@\t\r]/.test(value) && !/^-?\d+(\.\d+)?$/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

function amountCell(amount: Minor | null, currency: Currency): string {
  return amount === null ? UNKNOWN_AMOUNT : toDecimalText(amount, currency)
}

export function buildItemsCsv(views: ItemView[]): string {
  const header = [
    '裙名', '品牌', '款式', '颜色', '尺码', '标签', '记录状态', '付款进度', '截止状态', '币种',
    '商品总价', '计划总价', '预计总花费', '应付定金', '已付定金', '应付尾款', '已付尾款', '待补尾款',
    '全部待付', '已付净额', '费用明细', '尾款截止日', '时区', '购买渠道', '来源链接', '收货日期', '备注',
    // New columns go to the end, so that spreadsheets built on an earlier export keep working.
    '店家名称', '店家链接', '再贩计划',
  ]
  const rows = views.map(({ item, finance, stage, urgency }) => {
    const money = (amount: Minor | null) => amountCell(amount, item.currency)
    // Records without a plan have no agreed terms, which is different from "to be confirmed".
    const terms = (amount: Minor | null) => (item.hasPaymentPlan ? money(amount) : '')
    return [
      item.name,
      item.brand,
      item.style,
      item.color,
      item.size,
      item.tags.join('、'),
      LIFECYCLE_LABELS[item.lifecycle],
      item.hasPaymentPlan ? STAGE_LABELS[stage] : '',
      finance.collectible ? URGENCY_LABELS[urgency.level] : '',
      CURRENCY_LABELS[item.currency],
      item.hasPaymentPlan || item.price !== null ? money(item.price) : '',
      terms(finance.planTotal),
      item.hasPaymentPlan || finance.expectedCost !== null ? money(finance.expectedCost) : '',
      terms(finance.deposit.due),
      terms(finance.deposit.net),
      terms(finance.balance.due),
      terms(finance.balance.net),
      terms(finance.balance.open),
      terms(finance.outstanding),
      terms(finance.netPaid),
      item.fees.map((fee) => `${feeName(fee)}（${FEE_MODE_LABELS[fee.mode]}）${money(fee.amount)}`).join('；'),
      item.deadline ?? '',
      item.hasPaymentPlan ? item.timeZone : '',
      item.channel,
      item.url,
      item.receivedDate ?? '',
      item.notes,
      item.shopName ?? '',
      item.shopUrl ?? '',
      RESTOCK_LABELS[item.restockStatus],
    ]
  })
  return toCsv([header, ...rows])
}

export function buildLedgerCsv(views: ItemView[]): string {
  const header = ['日期', '裙名', '品牌', '类型', '付款项目', '币种', '金额', '状态', '备注', '登记时间', '作废时间']
  const rows = views
    .flatMap(({ item }) => item.ledger.map((entry) => ({ item, entry })))
    .sort((a, b) => a.entry.date.localeCompare(b.entry.date) || a.entry.createdAt.localeCompare(b.entry.createdAt))
    .map(({ item, entry }) => [
      entry.date,
      item.name,
      item.brand,
      entry.reallocation
        ? entry.type === 'PAYMENT' ? '多付转入' : '多付转出'
        : entry.type === 'PAYMENT' ? '付款' : '退款',
      targetName(item, entry.target),
      CURRENCY_LABELS[item.currency],
      amountCell(entry.type === 'PAYMENT' ? entry.amount : -entry.amount, item.currency),
      entry.voidedAt === null ? '有效' : '已作废',
      entry.note,
      formatTimestamp(entry.createdAt),
      entry.voidedAt === null ? '' : formatTimestamp(entry.voidedAt),
    ])
  return toCsv([header, ...rows])
}
