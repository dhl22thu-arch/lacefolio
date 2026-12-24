import { addDays, localDateInZone } from '@/domain/dates'
import { cancelOrder, confirmReceipt, createEmptyItem } from '@/domain/item'
import { recordPayment } from '@/domain/ledger'
import { MAX_AMOUNT } from '@/domain/money'
import { BALANCE_TARGET, DEPOSIT_TARGET, type Currency, type Item, type PaymentTarget } from '@/domain/types'
import type { SeedPhoto } from './seed'

/** A fictional collection that contains every state the app can show. */

export const ZONE = 'Asia/Shanghai'
export const today = localDateInZone(new Date(), ZONE)
export const inDays = (days: number) => addDays(today, days)

let counter = 0
const nextId = (prefix: string) => `${prefix}-${(counter += 1)}`

export function plan(overrides: Partial<Item> & { currency?: Currency } = {}): Item {
  // Later calls count as created later, so the order in lists is predictable.
  const now = new Date(Date.now() - 86_400_000 * 30 + counter * 60_000).toISOString()
  return {
    ...createEmptyItem({ id: nextId('item'), currency: overrides.currency ?? 'CNY', timeZone: ZONE, now }),
    lifecycle: 'PLANNED',
    hasPaymentPlan: true,
    ...overrides,
  }
}

export function paid(item: Item, target: PaymentTarget, amount: number, date = inDays(-20)): Item {
  return recordPayment(
    item,
    { target, amount, date, note: '' },
    { operationId: nextId('op'), now: `${date}T12:00:00.000Z`, today, createId: () => nextId('entry') },
  )
}

const palette: SeedPhoto['colors'][] = [
  ['#7c2f42', '#f4e3da', '#d9b9ae'],
  ['#2f3f63', '#e8ecf2', '#b9c3d6'],
  ['#f3e6d8', '#8f9f8a', '#5d6f5c'],
  ['#c98a9b', '#fbf1ea', '#e6cfc4'],
  ['#3d2c3a', '#efe2ea', '#c7a9bb'],
  ['#ead7b0', '#6e7f96', '#46566d'],
]

export const photos: SeedPhoto[] = palette.map((colors, index) => ({
  id: `photo-${index + 1}`,
  width: index % 3 === 2 ? 1200 : 900,
  height: index % 3 === 2 ? 900 : 1200,
  colors,
}))

export function collection(): Item[] {
  const overdue = paid(
    plan({
      name: '雾中蔷薇园 提花长款吊带裙',
      brand: '雾野裁缝铺',
      style: 'JSK',
      color: '酒红',
      size: 'M',
      price: 128000,
      deposit: 30000,
      deadline: inDays(-2),
      tags: ['提花', '长款'],
      photoIds: ['photo-1', 'photo-4'],
      fees: [
        { id: 'fee-shipping', kind: 'SHIPPING', label: '', mode: 'BUNDLED', amount: 2000 },
        { id: 'fee-proxy', kind: 'PROXY', label: '', mode: 'SEPARATE', amount: 3000 },
      ],
      channel: '官网',
      url: 'https://example.com/rose-garden',
      notes: '客服确认过可以延后两天补款。\n想搭配米色蕾丝袜。',
    }),
    DEPOSIT_TARGET,
    30000,
  )
  const dueToday = paid(
    plan({
      name: '星屑温室',
      brand: '白鹭洋装店',
      style: 'OP',
      color: '墨蓝',
      size: 'S',
      price: 89800,
      deposit: 20000,
      deadline: today,
      photoIds: ['photo-2'],
      shopName: '白鹭洋装店 杭州旗舰店',
      shopUrl: 'https://bailu.tmall.com/',
      restockStatus: 'PLANNED',
    }),
    DEPOSIT_TARGET,
    20000,
  )
  const upcoming = paid(
    plan({
      currency: 'JPY',
      name: '午后琴房的约定',
      brand: '月岛制衣所',
      style: 'OP',
      color: '象牙白',
      size: 'M',
      price: 38500,
      deposit: 10000,
      deadline: inDays(3),
      photoIds: ['photo-3'],
    }),
    DEPOSIT_TARGET,
    10000,
  )
  const partial = paid(
    paid(
      plan({
        name: '胡桃夹子舞会',
        brand: '雾野裁缝铺',
        style: 'JSK',
        color: '墨绿',
        size: 'L',
        price: 76000,
        deposit: 15000,
        deadline: inDays(26),
        photoIds: ['photo-5'],
      }),
      DEPOSIT_TARGET,
      15000,
    ),
    BALANCE_TARGET,
    20000,
  )
  const unknown = plan({
    name: '晚祷与白百合',
    brand: '白鹭洋装店',
    style: 'JSK',
    price: null,
    deposit: 20000,
    photoIds: ['photo-6'],
  })
  const feeLeft = paid(
    paid(
      plan({
        name: '花信风 半裙',
        brand: '月岛制衣所',
        style: 'SK',
        color: '灰粉',
        price: 42000,
        deposit: 10000,
        deadline: inDays(-12),
        fees: [{ id: 'fee-tax', kind: 'TAX', label: '', mode: 'SEPARATE', amount: 4560 }],
        photoIds: ['photo-4'],
      }),
      DEPOSIT_TARGET,
      10000,
    ),
    BALANCE_TARGET,
    32000,
  )
  const settled = paid(
    paid(plan({ name: '旧信笺', brand: '白鹭洋装店', price: 52000, deposit: 12000 }), DEPOSIT_TARGET, 12000),
    BALANCE_TARGET,
    40000,
  )
  const cancelled = cancelOrder(
    paid(plan({ name: '银杏邮局', brand: '月岛制衣所', price: 66000, deposit: 16000 }), DEPOSIT_TARGET, 16000),
    inDays(-5),
  )
  const owned = [
    confirmReceipt(
      paid(
        paid(
          plan({ name: '玻璃花窗', brand: '雾野裁缝铺', style: 'OP', color: '黑', size: 'M', price: 98000, deposit: 30000, photoIds: ['photo-5'], tags: ['哥特'], shopName: '二手转让', restockStatus: 'NOT_PLANNED' }),
          DEPOSIT_TARGET,
          30000,
        ),
        BALANCE_TARGET,
        68000,
      ),
      inDays(-40),
    ),
    confirmReceipt(
      paid(
        plan({ name: '薄荷汽水', brand: '白鹭洋装店', style: 'JSK', color: '薄荷绿', size: 'S', price: 45000, deposit: 10000, deadline: inDays(9), photoIds: ['photo-3'], tags: ['碎花', '夏季'] }),
        DEPOSIT_TARGET,
        10000,
      ),
      inDays(-3),
    ),
    plan({ name: '祖母的茶会', brand: '', lifecycle: 'OWNED', hasPaymentPlan: false, currency: 'USD', price: 21050, photoIds: ['photo-1'], tags: ['碎花'] }),
    plan({ name: '无名旧裙', lifecycle: 'OWNED', hasPaymentPlan: false }),
  ]
  const wish = (overrides: Partial<Item>) => plan({ lifecycle: 'WISHLIST', hasPaymentPlan: false, ...overrides })
  return [
    overdue,
    dueToday,
    upcoming,
    partial,
    unknown,
    feeLeft,
    settled,
    cancelled,
    ...owned,
    wish({ name: '极光邮差', brand: '月岛制衣所', referencePrice: 86000, release: { saleType: 'PREORDER', releaseDate: inDays(18) }, photoIds: ['photo-2'], tags: ['印花'], shopName: '雾月洋装原创设计', shopUrl: 'https://shop123456789.taobao.com/', restockStatus: 'PLANNED' }),
    wish({ name: '苹果园的第七日', brand: '雾野裁缝铺', referencePrice: 129900, photoIds: ['photo-1'], tags: ['印花', '长款'], shopUrl: 'https://www.example.com/shop', restockStatus: 'NOT_PLANNED' }),
    wish({ name: '只记了名字的裙子' }),
  ]
}

export const LONG_NAME = '春日限定·雾中蔷薇园与第七座玻璃温室的午后茶会重工刺绣提花长款吊带连衣裙（预约再贩版）'
export const OVERPAID_NAME = `多付了定金的${LONG_NAME}`
/** Links copied from the website carry long tracking parameters. */
export const LONG_SHOP_URL = `https://shop123456789.world.taobao.com/category-1234567890.htm?spm=${'a1z10.1-c.w5002-1234567890.4.'.repeat(20)}`

/** The usual collection plus records with the longest names and largest amounts the app accepts. */
export function demanding(): Item[] {
  const largest: Partial<Item> = {
    name: LONG_NAME,
    brand: '名字特别长的雾野裁缝铺与白鹭洋装店联合制作委员会',
    style: 'JSK',
    color: '雾霾蓝拼接象牙白',
    size: '定制尺码',
    tags: ['重工刺绣', '提花', '一个特别特别长的标签名字'],
    deadline: inDays(1),
    photoIds: ['photo-1', 'photo-2'],
    notes: '很长的备注'.repeat(30),
    shopName: '名字特别长的雾月洋装原创设计工作室官方旗舰店'.repeat(4),
    shopUrl: LONG_SHOP_URL,
    restockStatus: 'PLANNED',
  }
  return [
    ...collection(),
    plan({ ...largest, price: MAX_AMOUNT, deposit: 1 }),
    plan({ ...largest, currency: 'JPY', price: MAX_AMOUNT, deposit: 1, deadline: inDays(-1) }),
    plan({ ...largest, currency: 'USD', price: MAX_AMOUNT, deposit: MAX_AMOUNT - 1 }),
    // Paid far too much, so that refunds, corrections and transfers show the largest amounts too.
    paid(plan({ ...largest, name: OVERPAID_NAME, price: MAX_AMOUNT, deposit: 1 }), DEPOSIT_TARGET, MAX_AMOUNT),
    plan({ ...largest, lifecycle: 'OWNED', hasPaymentPlan: false, price: MAX_AMOUNT }),
    plan({ ...largest, lifecycle: 'WISHLIST', hasPaymentPlan: false, referencePrice: MAX_AMOUNT }),
  ]
}
