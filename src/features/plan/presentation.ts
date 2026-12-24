import { useRouter } from 'vue-router'
import type { IconName } from '@/components/icons'
import type { Tone } from '@/components/StatusPill.vue'
import { formatShortDate, weekdayLabel } from '@/domain/dates'
import { feeName, openBalanceLabel, STAGE_LABELS, targetName, URGENCY_LABELS } from '@/domain/labels'
import type { ItemView, MetricKey } from '@/domain/selectors'
import type { Minor } from '@/domain/types'
import { useUiStore } from '@/stores/ui'

/** How calculated states look. No amounts are computed here. */

export interface StatusDisplay {
  tone: Tone
  icon: IconName
  text: string
  strong: boolean
}

export function statusDisplay({ stage, urgency }: ItemView): StatusDisplay | null {
  if (stage === 'NONE') return null
  if (stage === 'CANCELLED') return { tone: 'neutral', icon: 'ban', text: STAGE_LABELS.CANCELLED, strong: false }
  if (stage === 'SETTLED') return { tone: 'success', icon: 'checkCircle', text: STAGE_LABELS.SETTLED, strong: false }
  const text = URGENCY_LABELS[urgency.level]
  const strong = urgency.highlight
  switch (urgency.level) {
    case 'OVERDUE':
      return { tone: 'danger', icon: 'alert', text, strong }
    case 'TODAY':
      return { tone: 'warning', icon: 'bell', text, strong }
    case 'UPCOMING':
      return { tone: 'warning', icon: 'clock', text, strong }
    case 'VERIFY':
      return { tone: 'warning', icon: 'question', text, strong }
    case 'CLEAR':
      return { tone: 'accent', icon: 'coin', text: STAGE_LABELS[stage], strong: false }
    case 'UNSCHEDULED':
      return { tone: 'neutral', icon: 'question', text, strong }
    default:
      return { tone: 'neutral', icon: 'calendar', text, strong }
  }
}

/** The one amount a card puts first: the balance while it is open, then whatever is still unpaid. */
export function primaryFigure({ item, finance }: ItemView): { label: string; amount: Minor | null } {
  if (finance.balance.open !== 0) return { label: openBalanceLabel(item), amount: finance.balance.open }
  if (finance.deposit.open !== 0) return { label: '待付定金', amount: finance.deposit.open }
  const fee = finance.fees.find((line) => line.open !== 0)
  if (fee) return { label: `待付${feeName(fee.fee)}`, amount: fee.open }
  return { label: '已付净额', amount: finance.netPaid }
}

export function deadlineText({ item, urgency }: ItemView): string {
  if (item.deadline === null) return '尾款截止日未定'
  return `${formatShortDate(item.deadline, urgency.today)} ${weekdayLabel(item.deadline)}截止`
}

export function progressText({ finance }: ItemView): string {
  return finance.progress === null ? '总价待确认' : `已付 ${Math.floor(finance.progress * 100)}%`
}

export interface QuickAction {
  label: string
  icon: IconName
  run: () => void
}

/** The next useful step for a record, one tap away from every list. */
export function useQuickActions(): (view: ItemView) => QuickAction | null {
  const ui = useUiStore()
  const router = useRouter()
  return ({ item, next }) => {
    switch (next.kind) {
      case 'PAY': {
        const { target } = next.line
        return {
          label: `记录${targetName(item, target)}`,
          icon: 'coin',
          run: () => ui.openSheet({ kind: 'PAYMENT', itemId: item.id, target }),
        }
      }
      case 'CONFIRM_AMOUNT':
        return { label: '填写金额', icon: 'pencil', run: () => void router.push(`/items/${item.id}/edit`) }
      case 'CONFIRM_RECEIPT':
        return { label: '确认收货', icon: 'box', run: () => ui.openSheet({ kind: 'RECEIPT', itemId: item.id }) }
      case 'NONE':
        return null
    }
  }
}

export const METRIC_LABELS: Record<MetricKey, string> = {
  MONTH_DUE: '本月待补尾款',
  OVERDUE: '已逾期金额',
  DEPOSIT_PAID: '已付定金',
  BALANCE_PAID: '已付尾款',
}
