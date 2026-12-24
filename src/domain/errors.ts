/** Business-rule violations. Messages are shown to the user as they are. */
export const DOMAIN_MESSAGES = {
  NAME_REQUIRED: '请填写裙名',
  TEXT_TOO_LONG: '文字太长了，请精简后再保存',
  TOO_MANY_TAGS: '标签太多了，请保留 30 个以内',
  TOO_MANY_PHOTOS: '一条记录最多保存 20 张照片',
  TOO_MANY_FEES: '一条记录最多添加 20 项费用',
  TOO_MANY_ENTRIES: '这条记录的付款流水过多，无法继续添加',
  INVALID_ID: '记录编号无效',
  INVALID_LIFECYCLE: '记录状态与付款计划不一致',
  INVALID_CURRENCY: '不支持的币种',
  INVALID_AMOUNT: '金额无效',
  INVALID_DATE: '日期无效',
  INVALID_TIME_ZONE: '时区无效',
  INVALID_FEE: '费用设置无效',
  INVALID_RELEASE: '发售信息无效',
  INVALID_SHOP_URL: '店家链接无效',
  INVALID_RESTOCK: '再贩计划无效',
  DUPLICATE_FEE: '费用编号重复',
  DEPOSIT_EXCEEDS_PRICE: '定金不能高于商品总价',

  AMOUNT_NOT_POSITIVE: '金额必须大于 0',
  FUTURE_DATE: '日期不能晚于今天',
  NOT_COLLECTIBLE: '这条记录当前没有待付款项，不能记录付款',
  UNKNOWN_TARGET: '找不到对应的付款项目',
  FEE_NOT_SEPARATE: '只有“单独支付”的费用可以单独记账',
  DUPLICATE_ENTRY: '付款流水编号重复',
  ENTRY_NOT_FOUND: '找不到这笔流水，它可能已在别处更新',
  ENTRY_VOIDED: '这笔流水已经作废',
  PAYMENT_HAS_REFUNDS: '这笔付款已有关联退款，请先作废对应的退款',
  REFUND_WITHOUT_PAYMENT: '退款必须对应一笔有效付款',
  REFUND_EXCEEDS_PAYMENT: '退款金额超过了这笔付款的可退金额',
  REFUND_BEFORE_PAYMENT: '退款日期不能早于付款日期',
  REALLOCATION_LOCKED: '多付转移记录不能直接更正，可以作废后重新转移',
  REALLOCATION_INVALID: '转移金额超过了多付金额或对方待付金额',

  PRICE_UNKNOWN: '商品总价尚未确认，无法同步降价',
  REDUCTION_TOO_LARGE: '降价后的总价会低于定金，请改为手动调整价格',
  CURRENCY_LOCKED: '已有付款记录，币种不能再更改',
  FEE_HAS_ENTRIES: '这项费用已有付款流水，不能删除',
  FEE_MODE_LOCKED: '这项费用已有有效付款，不能改为其他支付方式',
  PLAN_HAS_ENTRIES: '已有付款流水，不能关闭付款计划',
  WRONG_LIFECYCLE: '当前状态不支持这个操作',
} as const

export type DomainErrorCode = keyof typeof DOMAIN_MESSAGES

export class DomainError extends Error {
  readonly code: DomainErrorCode

  constructor(code: DomainErrorCode) {
    super(DOMAIN_MESSAGES[code])
    this.name = 'DomainError'
    this.code = code
  }
}

export function assertRule(condition: boolean, code: DomainErrorCode): asserts condition {
  if (!condition) throw new DomainError(code)
}
