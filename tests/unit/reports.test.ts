import { describe, expect, it } from 'vitest'
import { cancelOrder } from '@/domain/item'
import { buildView } from '@/domain/selectors'
import { buildItemsCsv, buildLedgerCsv } from '@/reports/csv'
import { buildDeadlineCalendar } from '@/reports/ics'
import { makeFee, makeItem, payBalance, payDeposit, TODAY, yuan } from '../support/factories'

const now = new Date('2026-12-23T04:00:00Z')
const view = (item: Parameters<typeof buildView>[0]) => buildView(item, now)

describe('CSV reports', () => {
  it('uses calculated values and marks unknown amounts', () => {
    const csv = buildItemsCsv([
      view(payDeposit(makeItem({ name: '有尾款', fees: [makeFee('SEPARATE', yuan(30))] }), yuan(300))),
      view(makeItem({ name: '价格未知', price: null })),
    ])
    expect(csv.startsWith('\uFEFF')).toBe(true)
    const [header, first, second] = csv.slice(1).split('\r\n').map((line) => line.split(','))
    const cell = (row: string[] | undefined, name: string) => row?.[header!.indexOf(name)]
    expect(cell(first, '待补尾款')).toBe('700.00')
    expect(cell(first, '全部待付')).toBe('730.00')
    expect(cell(first, '费用明细')).toBe('运费（单独支付）30.00')
    expect(cell(second, '商品总价')).toBe('待确认')
    expect(cell(second, '全部待付')).toBe('待确认')
  })

  it('escapes quotes, separators and spreadsheet formulas', () => {
    const csv = buildItemsCsv([view(makeItem({ name: '=HYPERLINK("http://x")', brand: '甲,乙', notes: '第一行\n第二行' }))])
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`)
    expect(csv).toContain('"甲,乙"')
    expect(csv).toContain('"第一行\n第二行"')
  })

  it('lists payments by date', () => {
    const item = payBalance(payDeposit(makeItem({ name: '裙子' }), yuan(300), '2026-12-20'), yuan(100), '2026-12-10')
    const lines = buildLedgerCsv([view(item)]).trim().split('\r\n')
    expect(lines).toHaveLength(3)
    expect(lines[1]).toContain('2026-12-10,裙子')
    expect(lines[2]).toContain('定金,人民币,300.00,有效')
  })
})

describe('calendar export', () => {
  const open = makeItem({ id: 'dress-1', name: '秘密裙子', brand: '秘密品牌', deadline: '2026-12-31', revision: 7 })
  const calendar = (items = [open]) => buildDeadlineCalendar(items.map(view), now)

  it('creates all-day events with stable identifiers', () => {
    const text = calendar()
    expect(text).toContain('UID:balance-dress-1@lacefolio')
    expect(text).toContain('SEQUENCE:7')
    expect(text).toContain('DTSTART;VALUE=DATE:20261231')
    expect(text).toContain('DTEND;VALUE=DATE:20270101')
    expect(calendar()).toBe(text)
  })

  it('reveals neither names, brands nor amounts', () => {
    expect(calendar()).not.toMatch(/秘密|700|1000|¥/)
  })

  it('leaves out settled, cancelled and undated orders', () => {
    const settled = payBalance(payDeposit(makeItem({ deadline: '2026-12-31' }), yuan(300)), yuan(700))
    const text = calendar([settled, cancelOrder(open, TODAY), makeItem()])
    expect(text).not.toContain('BEGIN:VEVENT')
  })

  it('follows the line format of the standard', () => {
    const lines = calendar().split('\r\n')
    expect(lines.at(-1)).toBe('')
    const encoder = new TextEncoder()
    expect(lines.every((line) => encoder.encode(line).length <= 75)).toBe(true)
    expect(calendar().replaceAll('\r\n ', '')).toContain('DESCRIPTION:请打开蕾丝手账查看。此日程是导出时的快照，付款或改期后请重新导出或手动删除。')
  })
})
