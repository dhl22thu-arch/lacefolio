import { useRouter } from 'vue-router'
import { deviceTimeZone, localDateInZone } from '@/domain/dates'
import { cancelOrder, financeImpact, restoreOrder, undoReceipt } from '@/domain/item'
import { formatMoney } from '@/domain/money'
import type { ItemView } from '@/domain/selectors'
import type { Item } from '@/domain/types'
import { buildDeadlineCalendar } from '@/reports/ics'
import { goBack } from '@/router'
import { downloadFile } from '@/shared/share'
import { describeError } from '@/storage/errors'
import { useLedgerStore } from '@/stores/ledger'
import { useUiStore } from '@/stores/ui'

/** Lifecycle changes, deletion and export of a single record, each confirmed with its impact. */
export function useItemActions(view: () => ItemView | undefined) {
  const ledger = useLedgerStore()
  const ui = useUiStore()
  const router = useRouter()

  async function apply(item: Item, change: (current: Item) => Item, message: string): Promise<void> {
    try {
      await ledger.update({ id: item.id, expectedRevision: item.revision, change })
      ui.toast(message, 'success')
    } catch (error) {
      ui.toast(describeError(error), 'danger')
    }
  }

  async function cancel(): Promise<void> {
    const current = view()
    if (!current) return
    const { item, finance } = current
    const cancelled = cancelOrder(item, ledger.today)
    const paid = finance.netPaid > 0 ? `已付净额 ${formatMoney(finance.netPaid, item.currency)} 会继续计入支出，不会当作已经退款。` : ''
    const choice = await ui.ask({
      title: '取消这笔订单？',
      message: `取消后不再计算待付金额，也不再提醒。${paid}之后可以随时恢复。`,
      impact: { rows: financeImpact(item, cancelled), currency: item.currency },
      actions: [
        { value: 'back', label: '保留订单', role: 'cancel' },
        { value: 'cancel', label: '取消订单', role: 'destructive' },
      ],
    })
    if (choice === 'cancel') await apply(item, (latest) => cancelOrder(latest, ledger.today), '订单已取消')
  }

  async function restore(): Promise<void> {
    const current = view()
    if (!current) return
    const { item } = current
    const choice = await ui.ask({
      title: '恢复这笔订单？',
      message: '恢复后重新计算待付金额和截止提醒。',
      impact: { rows: financeImpact(item, restoreOrder(item)), currency: item.currency },
      actions: [
        { value: 'back', label: '不恢复', role: 'cancel' },
        { value: 'restore', label: '恢复订单', role: 'primary' },
      ],
    })
    if (choice === 'restore') await apply(item, restoreOrder, '订单已恢复')
  }

  async function takeOut(): Promise<void> {
    const item = view()?.item
    if (!item) return
    const choice = await ui.ask({
      title: '移出衣橱？',
      message: item.hasPaymentPlan
        ? '这件裙子会回到定尾计划，付款流水和照片都保留。'
        : '这件裙子会回到心愿单，资料和照片都保留。',
      actions: [
        { value: 'back', label: '留在衣橱', role: 'cancel' },
        { value: 'move', label: '移出衣橱', role: 'primary' },
      ],
    })
    if (choice === 'move') await apply(item, undoReceipt, item.hasPaymentPlan ? '已移回定尾计划' : '已移回心愿单')
  }

  async function remove(): Promise<void> {
    const current = view()
    if (!current) return
    const { item, finance } = current
    const lost = [
      item.ledger.length > 0 ? `${item.ledger.length} 笔付款流水` : '',
      item.photoIds.length > 0 ? `${item.photoIds.length} 张照片` : '',
    ].filter(Boolean)
    const choice = await ui.ask({
      title: `删除“${item.name}”？`,
      message: [
        lost.length > 0 ? `${lost.join('和')}会一起删除，不能恢复。` : '删除后不能恢复。',
        finance.netPaid > 0
          ? `${formatMoney(finance.netPaid, item.currency)} 的已付记录也会从统计中消失。如果只是不买了，建议改用“取消订单”。`
          : '',
      ]
        .filter(Boolean)
        .join('\n'),
      actions: [
        { value: 'back', label: '保留', role: 'cancel' },
        { value: 'delete', label: '删除', role: 'destructive' },
      ],
    })
    if (choice !== 'delete') return
    try {
      await ledger.remove(item)
      ui.toast('已删除', 'success')
      goBack('/')
    } catch (error) {
      ui.toast(describeError(error), 'danger')
    }
  }

  async function exportDeadline(): Promise<void> {
    const current = view()
    if (current) await exportCalendar([current])
  }

  function copy(): void {
    const item = view()?.item
    if (item) void router.push(`/new/plan?copy=${item.id}`)
  }

  const exportCalendar = useCalendarExport()
  return { cancel, restore, takeOut, remove, exportDeadline, copy }
}

/** Explains what a calendar file can and cannot do before creating it. */
export function useCalendarExport(): (views: ItemView[]) => Promise<void> {
  const ui = useUiStore()
  return async (views) => {
    const choice = await ui.ask({
      title: '导出到日历',
      message:
        '日历里的日程只是导出那一刻的快照。付款或改期后，需要重新导出或手动删除。能否准时提醒取决于系统日历的设置。\n\n日程标题不会写裙名和金额。',
      actions: [
        { value: 'back', label: '取消', role: 'cancel' },
        { value: 'export', label: '导出', role: 'primary' },
      ],
    })
    if (choice !== 'export') return
    const now = new Date()
    const name = `Lacefolio_Calendar_${localDateInZone(now, deviceTimeZone())}.ics`
    downloadFile(new File([buildDeadlineCalendar(views, now)], name, { type: 'text/calendar' }))
  }
}
