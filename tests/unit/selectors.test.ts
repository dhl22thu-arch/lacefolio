import { describe, expect, it } from 'vitest'
import { cancelOrder, confirmReceipt } from '@/domain/item'
import {
  buildView,
  computeMetrics,
  distinctBrands,
  EMPTY_PLAN_FILTER,
  filterGallery,
  filterPlans,
  matchesQuery,
  missingInfo,
  planSections,
  planTimeline,
  wardrobeSummary,
  type PlanSort,
} from '@/domain/selectors'
import { feeTarget, type Item } from '@/domain/types'
import { makeFee, makeItem, pay, payBalance, payDeposit, TODAY, yuan } from '../support/factories'

const now = new Date('2026-12-23T04:00:00Z') // 23 December, noon in Shanghai

const views = (items: Item[]) => items.map((item) => buildView(item, now))
const names = (list: { item: Item }[]) => list.map((view) => view.item.name)

/** An order whose deposit is already paid, so exactly `balance` is left. */
function openBalance(name: string, balance: number, overrides: Partial<Item> = {}): Item {
  return makeItem({ name, price: yuan(balance), deposit: 0, ...overrides })
}

describe('acceptance 12: monthly and overdue totals', () => {
  const items = [
    openBalance('上月逾期', 100, { deadline: '2026-11-20' }),
    openBalance('本月逾期', 200, { deadline: '2026-12-05' }),
    openBalance('本月未到', 300, { deadline: '2026-12-28' }),
    openBalance('下月', 999, { deadline: '2027-01-05' }),
    openBalance('没有日期', 999),
  ]

  it('counts this month including its overdue part, and overdue across all months', () => {
    const metrics = computeMetrics(views(items))
    expect(metrics.MONTH_DUE.totals).toEqual({ CNY: yuan(500) })
    expect(metrics.OVERDUE.totals).toEqual({ CNY: yuan(300) })
    expect(metrics.MONTH_DUE.contributions.map((entry) => entry.view.item.name)).toEqual(['本月逾期', '本月未到'])
    expect(metrics.OVERDUE.contributions.map((entry) => entry.view.item.name)).toEqual(['上月逾期', '本月逾期'])
  })

  it('totals always equal their contributing records', () => {
    for (const metric of Object.values(computeMetrics(views(items)))) {
      const sum = metric.contributions.reduce((total, entry) => total + entry.amount, 0)
      expect(sum).toBe(metric.totals.CNY ?? 0)
    }
  })

  it('never mixes currencies', () => {
    const mixed = [
      openBalance('人民币', 100, { deadline: '2026-12-28' }),
      makeItem({ currency: 'JPY', price: 20_000, deposit: 0, deadline: '2026-12-28', timeZone: 'Asia/Tokyo' }),
    ]
    expect(computeMetrics(views(mixed)).MONTH_DUE.totals).toEqual({ CNY: yuan(100), JPY: 20_000 })
  })

  it('reports unknown amounts instead of counting them as zero', () => {
    const metrics = computeMetrics(
      views([
        makeItem({ price: null, deadline: '2026-12-28' }),
        makeItem({ price: null, deadline: '2026-12-01' }),
      ]),
    )
    expect(metrics.MONTH_DUE.totals).toEqual({})
    expect(metrics.MONTH_DUE.unknown).toHaveLength(2)
    expect(metrics.OVERDUE.unknown).toHaveLength(1)
  })

  it('keeps lifetime payments of cancelled orders in the paid totals', () => {
    const cancelled = cancelOrder(payDeposit(makeItem({ deadline: '2026-12-01' }), yuan(300)), TODAY)
    const metrics = computeMetrics(views([cancelled, payBalance(payDeposit(makeItem(), yuan(300)), yuan(50))]))
    expect(metrics.DEPOSIT_PAID.totals).toEqual({ CNY: yuan(600) })
    expect(metrics.BALANCE_PAID.totals).toEqual({ CNY: yuan(50) })
    expect(metrics.OVERDUE.totals).toEqual({})
    expect(metrics.MONTH_DUE.totals).toEqual({})
  })

  it('counts an owned dress with an open balance exactly once', () => {
    const owned = confirmReceipt(openBalance('已收货', 100, { deadline: '2026-12-28' }), TODAY)
    const all = views([owned])
    expect(computeMetrics(all).MONTH_DUE.totals).toEqual({ CNY: yuan(100) })
    expect(filterPlans(all, EMPTY_PLAN_FILTER)).toHaveLength(1)
    expect(wardrobeSummary(all).count).toBe(1)
  })
})

describe('plan sections', () => {
  const fee = makeFee('SEPARATE', yuan(30))
  const feeOnly = payBalance(payDeposit(makeItem({ name: '只剩运费', fees: [fee] }), yuan(300)), yuan(700))
  const items = [
    openBalance('没有日期', 100, { createdAt: '2026-12-01T00:00:00.000Z', brand: '乙牌' }),
    openBalance('五天后', 500, { deadline: '2026-12-28', createdAt: '2026-12-02T00:00:00.000Z', brand: '甲牌' }),
    openBalance('逾期', 300, { deadline: '2026-12-20', createdAt: '2026-12-03T00:00:00.000Z', brand: '甲牌' }),
    openBalance('今天', 400, { deadline: '2026-12-23', createdAt: '2026-12-04T00:00:00.000Z' }),
    openBalance('下个月', 200, { deadline: '2027-01-20', createdAt: '2026-12-05T00:00:00.000Z' }),
    makeItem({ name: '待核实', price: null, deadline: '2026-12-10' }),
    feeOnly,
    pay(feeOnly, feeTarget(fee.id), yuan(30)),
    cancelOrder(makeItem({ name: '取消了' }), TODAY),
  ]
  const sections = (sort: PlanSort) =>
    planSections(filterPlans(views(items), EMPTY_PLAN_FILTER), sort).map((section) => ({
      title: section.title,
      names: names(section.views),
    }))

  it('sorts by urgency: overdue, nearest deadlines, undated, then folded groups', () => {
    expect(sections('DEADLINE')).toEqual([
      { title: '已逾期', names: ['逾期'] },
      { title: '需要核实金额', names: ['待核实'] },
      { title: '接下来', names: ['今天', '五天后', '下个月'] },
      { title: '未定截止日', names: ['没有日期'] },
      { title: '其他待付款项', names: ['只剩运费'] },
      { title: '已付清', names: ['只剩运费'] },
      { title: '已取消', names: ['取消了'] },
    ])
  })

  it('sorts amounts within one currency and puts unknown amounts last', () => {
    const [cny] = sections('AMOUNT')
    expect(cny?.title).toBe('CNY')
    expect(cny?.names).toEqual(['五天后', '今天', '逾期', '下个月', '没有日期', '只剩运费', '待核实'])
  })

  it('groups by brand and by creation date', () => {
    expect(sections('BRAND').map((section) => section.title)).toEqual(['甲牌', '乙牌', '未填写品牌', '已付清', '已取消'])
    expect(sections('CREATED')[0]?.names.at(-1)).toBe('没有日期')
  })

  it('shows every plan record exactly once', () => {
    for (const sort of ['DEADLINE', 'AMOUNT', 'BRAND', 'CREATED'] as const) {
      expect(sections(sort).flatMap((section) => section.names)).toHaveLength(items.length)
    }
  })

  it('builds a timeline with distinct groups and one entry per day', () => {
    const sameDay = openBalance('同一天', 50, { deadline: '2026-12-28' })
    const timeline = planTimeline(views([...items, sameDay]))
    expect(timeline.map((group) => group.title)).toEqual([
      '已逾期',
      '需要核实金额',
      '今天',
      '未来 7 天',
      '更晚',
      '未定截止日',
      '其他待付款项',
    ])
    const week = timeline.find((group) => group.bucket === 'WEEK')
    expect(week?.days).toHaveLength(1)
    expect(week?.days[0]?.views).toHaveLength(2)
  })
})

describe('filters and search', () => {
  const items = [
    makeItem({ name: '月光花园连衣裙', brand: '星屑工坊', tags: ['甜系'], notes: '搭配白色蕾丝袜' }),
    makeItem({ name: 'Rose Letter JSK', brand: '蔷薇信', currency: 'JPY', price: 30_000, deposit: 5_000 }),
    payBalance(payDeposit(makeItem({ name: '付完了', brand: '星屑工坊' }), yuan(300)), yuan(700)),
  ]
  const run = (filter: Partial<typeof EMPTY_PLAN_FILTER>) =>
    names(filterPlans(views(items), { ...EMPTY_PLAN_FILTER, ...filter }))

  it('combines brand, currency and status', () => {
    expect(run({ brand: '星屑工坊' })).toEqual(['月光花园连衣裙', '付完了'])
    expect(run({ currency: 'JPY' })).toEqual(['Rose Letter JSK'])
    expect(run({ status: 'SETTLED' })).toEqual(['付完了'])
    expect(run({ brand: '星屑工坊', status: 'UNSCHEDULED' })).toEqual(['月光花园连衣裙'])
    expect(run({ status: 'UNCONFIRMED' })).toEqual([])
  })

  it('searches descriptive text without caring about case or width', () => {
    expect(run({ query: 'rose jsk' })).toEqual(['Rose Letter JSK'])
    expect(run({ query: 'ＪＳＫ' })).toEqual(['Rose Letter JSK'])
    expect(run({ query: '蕾丝 甜系' })).toEqual(['月光花园连衣裙'])
    expect(run({ query: '没有这条' })).toEqual([])
    expect(matchesQuery(items[0] as Item, '   ')).toBe(true)
  })

  it('counts open plans with missing prices and deadlines', () => {
    const missing = missingInfo(views([...items, makeItem({ price: null, deadline: '2027-01-01' })]))
    expect(missing.price).toHaveLength(1)
    // The settled record has no deadline either, but it no longer needs one.
    expect(missing.deadline).toHaveLength(2)
  })
})

describe('wishlist and wardrobe', () => {
  it('filters by brand and tag', () => {
    const wish = (name: string, brand: string, tags: string[]) =>
      makeItem({ name, brand, tags, lifecycle: 'WISHLIST', hasPaymentPlan: false, price: null, deposit: null })
    const all = views([wish('甲', '星屑工坊', ['甜系', 'OP']), wish('乙', '星屑工坊', ['OP']), wish('丙', '蔷薇信', [])])
    expect(names(filterGallery(all, { query: '', brand: '星屑工坊', tag: '甜系', restock: null }))).toEqual(['甲'])
    expect(distinctBrands(all)).toEqual(['蔷薇信', '星屑工坊'])
  })

  it('adds known costs per currency and counts the unknown ones', () => {
    const owned = (overrides: Partial<Item>) =>
      makeItem({ lifecycle: 'OWNED', hasPaymentPlan: false, deposit: null, ...overrides })
    const summary = wardrobeSummary(
      views([
        owned({ price: yuan(500) }),
        owned({ price: null }),
        owned({ price: 30_000, currency: 'JPY' }),
        makeItem({ lifecycle: 'OWNED', fees: [makeFee('BUNDLED', yuan(20)), makeFee('SEPARATE', yuan(30))] }),
        makeItem(),
      ]),
    )
    expect(summary).toEqual({ count: 4, totals: { CNY: yuan(1550), JPY: 30_000 }, unknownCount: 1 })
  })
})
