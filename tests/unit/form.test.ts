import { describe, expect, it } from 'vitest'
import {
  applyValues,
  formFromItem,
  mergeForms,
  normalizeTags,
  normalizeUrl,
  parseItemForm,
  previewFinance,
  type FormKind,
  type ItemForm,
} from '@/domain/form'
import { assertItemInvariants, createEmptyItem } from '@/domain/item'
import type { Item } from '@/domain/types'
import { makeFee, makeItem, NOW, TODAY, yuan } from '../support/factories'

const empty = () => createEmptyItem({ id: 'new-1', currency: 'CNY', timeZone: 'Asia/Shanghai', now: NOW })

function form(overrides: Partial<ItemForm> = {}): ItemForm {
  return {
    ...formFromItem(empty(), TODAY),
    name: '星夜信笺',
    priceText: '1280',
    depositText: '300',
    ...overrides,
  }
}

function errors(overrides: Partial<ItemForm>, kind: FormKind = 'PLAN') {
  const parsed = parseItemForm(form(overrides), kind, TODAY)
  return parsed.ok ? {} : parsed.errors
}

function save(overrides: Partial<ItemForm>, kind: FormKind = 'PLAN', base: Item = empty()): Item {
  const input = form(overrides)
  const parsed = parseItemForm(input, kind, TODAY)
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors))
  const item = applyValues(base, parsed.values, input, kind)
  assertItemInvariants(item)
  return item
}

describe('plan form', () => {
  it('starts with the deposit marked as unpaid', () => {
    expect(formFromItem(empty(), TODAY)).toMatchObject({ depositPaid: false, depositPaidDate: TODAY, deadline: '' })
  })

  it('creates a plan from the five short fields', () => {
    expect(save({ deadline: '2027-01-15' })).toMatchObject({
      lifecycle: 'PLANNED',
      hasPaymentPlan: true,
      price: yuan(1280),
      deposit: yuan(300),
      deadline: '2027-01-15',
      ledger: [],
    })
  })

  it('asks for an explicit choice instead of guessing what an empty amount means', () => {
    expect(errors({ priceText: '' }).price).toContain('价格待公布')
    expect(errors({ depositText: '' }).deposit).toContain('无定金')
    expect(save({ priceText: '', priceUnknown: true }).price).toBeNull()
    expect(save({ depositText: '', depositChoice: 'NONE' }).deposit).toBe(0)
    expect(save({ depositText: '', depositChoice: 'UNKNOWN' }).deposit).toBeNull()
  })

  it('reports field errors in Chinese', () => {
    expect(errors({ name: ' ' }).name).toBe('请填写裙名')
    expect(errors({ priceText: '12.345' }).price).toBe('金额最多保留两位小数')
    expect(errors({ currency: 'JPY', priceText: '1280.5' }).price).toBe('日元金额不能带小数')
    expect(errors({ depositText: '1280.01' }).deposit).toBe('定金不能高于商品总价')
    expect(errors({ url: 'javascript:alert(1)' }).url).toContain('链接格式不正确')
  })

  it('validates an initial payment only when it is switched on', () => {
    expect(errors({ depositPaid: false, depositPaidText: 'x' })).toEqual({})
    expect(errors({ depositPaid: true, depositPaidText: '' }).depositPaid).toBeDefined()
    expect(errors({ depositPaid: true, depositPaidText: '0' }).depositPaid).toBe('金额必须大于 0')
    expect(errors({ depositPaid: true, depositPaidText: '300', depositPaidDate: '2026-12-24' }).depositPaidDate).toBe(
      '日期不能晚于今天',
    )
    const parsed = parseItemForm(form({ depositPaid: true, depositPaidText: '100' }), 'PLAN', TODAY)
    expect(parsed).toMatchObject({ ok: true, depositPayment: { amount: yuan(100), date: TODAY } })
  })

  it('computes the balance live and treats bad input as unknown', () => {
    const balance = (overrides: Partial<ItemForm>) => previewFinance(empty(), form(overrides), 'PLAN').contractBalance
    expect(balance({})).toBe(yuan(980))
    expect(balance({ depositChoice: 'NONE' })).toBe(yuan(1280))
    expect(balance({ priceUnknown: true })).toBeNull()
    expect(balance({ depositText: 'abc' })).toBeNull()
    expect(balance({ depositText: '2000' })).toBeNull()
    const bundled = { id: 'fee-1', kind: 'SHIPPING', label: '', mode: 'BUNDLED', amountText: '20', amountUnknown: false } as const
    expect(balance({ fees: [bundled] })).toBe(yuan(1000))
  })

  it('round-trips an existing record without changes', () => {
    const item = makeItem({
      fees: [makeFee('SEPARATE', null), makeFee('BUNDLED', yuan(20.5), { label: '国际运费' })],
      deadline: '2027-01-15',
      tags: ['甜系'],
      release: { saleType: 'PREORDER', releaseDate: '2027-03-01' },
      url: 'https://example.com/dress',
      referencePrice: yuan(999),
    })
    const parsed = parseItemForm(formFromItem(item, TODAY), 'PLAN', TODAY)
    if (!parsed.ok) throw new Error('unexpected errors')
    expect(applyValues(item, parsed.values, formFromItem(item, TODAY), 'PLAN')).toEqual(item)
  })
})

describe('wish form and conversion', () => {
  const wish = () =>
    save(
      {
        name: '只有名字',
        priceText: '',
        depositText: '',
        referencePriceText: '1280.50',
        releaseDate: '2027-03-01',
        photoIds: ['photo-1'],
      },
      'WISH',
    )

  it('needs nothing but a name', () => {
    expect(save({ name: '只有名字', priceText: '', depositText: '' }, 'WISH')).toMatchObject({
      lifecycle: 'WISHLIST',
      hasPaymentPlan: false,
      price: null,
      deposit: null,
      deadline: null,
    })
  })

  it('converts in place without inventing a price, a payment or a deadline', () => {
    const base = wish()
    const start = formFromItem(base, TODAY)
    expect(start).toMatchObject({ priceText: '', deadline: '', referencePriceText: '1280.50' })
    const plan = save({ ...start, priceText: '1200', depositText: '200' }, 'PLAN', base)
    expect(plan).toMatchObject({
      id: base.id,
      lifecycle: 'PLANNED',
      price: yuan(1200),
      referencePrice: yuan(1280.5),
      photoIds: ['photo-1'],
      deadline: null,
      ledger: [],
      release: { releaseDate: '2027-03-01' },
    })
  })

  it('drops a reference price that belongs to another currency', () => {
    const base = wish()
    const start = formFromItem(base, TODAY)
    const plan = save({ ...start, currency: 'JPY', priceText: '25000', depositText: '5000' }, 'PLAN', base)
    expect(plan.referencePrice).toBeNull()
  })
})

describe('wardrobe form', () => {
  it('accepts a dress without price or payment plan', () => {
    expect(save({ priceText: '', depositText: '', receivedDate: '2026-12-01' }, 'WARDROBE')).toMatchObject({
      lifecycle: 'OWNED',
      hasPaymentPlan: false,
      price: null,
      receivedDate: '2026-12-01',
    })
  })

  it('can track outstanding payments for a dress that is already here', () => {
    expect(save({ trackPayments: true }, 'WARDROBE')).toMatchObject({
      lifecycle: 'OWNED',
      hasPaymentPlan: true,
      deposit: yuan(300),
    })
  })
})

describe('text clean-up', () => {
  it('extracts a link from copied share text and refuses other protocols', () => {
    expect(normalizeUrl('')).toBe('')
    expect(normalizeUrl('「裙子」https://example.com/item?id=1 点击链接直接打开')).toBe('https://example.com/item?id=1')
    expect(normalizeUrl('http://example.com/abc，复制本条信息')).toBe('http://example.com/abc')
    expect(normalizeUrl('example.com/a')).toBe('https://example.com/a')
    expect(normalizeUrl('javascript:alert(1)')).toBeNull()
    expect(normalizeUrl('data:text/html,hi')).toBeNull()
    expect(normalizeUrl('只是文字')).toBeNull()
  })

  it('normalises tags', () => {
    expect(normalizeTags(['#甜系', ' 甜系 ', '花嫁、OP，JSK', ''])).toEqual(['甜系', '花嫁', 'OP', 'JSK'])
  })
})

describe('acceptance 13: merging after a conflict', () => {
  it('keeps what the user typed and takes everything else from the latest record', () => {
    const base = form()
    const mine = { ...base, name: '我改的名字', priceText: '1300' }
    const theirs = { ...base, brand: '星屑工坊', priceText: '1250' }
    const { form: merged, conflicts } = mergeForms(base, mine, theirs)
    expect(merged).toMatchObject({ name: '我改的名字', priceText: '1300', brand: '星屑工坊' })
    expect(conflicts).toEqual(['priceText'])
  })
})
