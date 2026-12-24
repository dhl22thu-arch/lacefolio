import { addPlan, card, dialog, dumpLedger, openScreen, pay, saveForm } from './support/actions'
import { inDays, today } from './support/collection'
import { openApp, expect, test } from './support/test'

test('saves a plan with its paid deposit at once and records the balance in two taps', async ({ app }) => {
  await app.getByRole('link', { name: '添加第一条计划' }).click()
  await app.getByLabel('裙名').fill('月光花园连衣裙')
  await app.getByLabel('商品总价').fill('1280')
  await app.getByLabel('约定定金').fill('300')
  await app.getByLabel('尾款截止日').fill(inDays(3))
  await expect(app.getByText('¥980.00')).toBeVisible()
  const depositPaid = app.getByRole('switch', { name: '定金已支付' })
  await expect(depositPaid).not.toBeChecked()
  await depositPaid.check()
  await expect(app.getByLabel('实付定金')).toHaveValue('300')
  await saveForm(app)

  const plan = card(app, '月光花园连衣裙')
  await expect(plan).toContainText('即将到期')
  await expect(plan).toContainText('还有 3 天')
  await expect(plan).toContainText('全部待付 人民币 980.00')

  await plan.getByRole('button', { name: '记录尾款' }).click()
  const sheet = dialog(app, '记录付款')
  await expect(sheet.getByLabel('实付尾款')).toHaveValue('980')
  await expect(sheet.getByLabel('付款日期')).toHaveValue(today)
  await sheet.getByRole('button', { name: '保存付款记录' }).click()
  await expect(sheet).toBeHidden()

  await app.reload()
  await expect(app.getByText('已付清')).toBeVisible()
  const { items } = await dumpLedger(app)
  expect(items).toHaveLength(1)
  expect(items[0]?.ledger).toMatchObject([
    { type: 'PAYMENT', target: { kind: 'DEPOSIT' }, amount: 30000, date: today },
    { type: 'PAYMENT', target: { kind: 'BALANCE' }, amount: 98000, date: today },
  ])
})

test('keeps bundled and separate fees apart and moves on to the unpaid fee', async ({ app }) => {
  await app.getByRole('link', { name: '添加定尾计划' }).click()
  await app.getByLabel('裙名').fill('雾中蔷薇园')
  await app.getByLabel('商品总价').fill('1280')
  await app.getByLabel('约定定金').fill('300')
  await app.getByLabel('尾款截止日').fill(inDays(-1))
  await app.getByRole('switch', { name: '定金已支付' }).check()
  await app.getByRole('button', { name: /更多资料/ }).click()
  await app.getByRole('button', { name: '添加费用' }).click()
  const shipping = app.getByRole('group', { name: '第 1 项费用' })
  await shipping.getByLabel('金额', { exact: true }).fill('20')
  await app.getByRole('button', { name: '添加费用' }).click()
  const proxy = app.getByRole('group', { name: '第 2 项费用' })
  await proxy.getByLabel('费用类型').selectOption({ label: '代购费' })
  await proxy.getByText('单独支付').click()
  await proxy.getByLabel('金额', { exact: true }).fill('30')
  await saveForm(app)

  const plan = card(app, '雾中蔷薇园')
  await expect(plan).toContainText('已逾期 1 天')
  await expect(plan).toContainText('计划总价人民币 1300.00¥1,300.00')
  await pay(plan, app, '记录尾款', '400')
  await expect(plan).toContainText('待补尾款人民币 600.00')
  await expect(plan).toContainText('全部待付 人民币 630.00')

  await pay(plan, app, '记录尾款')
  await expect(plan).not.toContainText('已逾期')
  await expect(plan).toContainText('待付代购费人民币 30.00')
  await pay(plan, app, '记录代购费')
  await expect(app.getByText('已付清')).toBeVisible()
})

test('asks before saving an overpayment and leaves the agreed balance unchanged', async ({ app }) => {
  await addPlan(app, { name: '旧信笺', price: '1000', deposit: '300' })
  const plan = card(app, '旧信笺')
  await plan.getByRole('button', { name: '记录定金' }).click()
  const sheet = dialog(app, '记录付款')
  await sheet.getByLabel('实付定金').fill('320')
  await sheet.getByRole('button', { name: '保存付款记录' }).click()
  await app.getByRole('button', { name: '返回修改' }).click()
  await expect(sheet.getByLabel('实付定金')).toHaveValue('320')
  await sheet.getByRole('button', { name: '保存付款记录' }).click()
  await app.getByRole('button', { name: '确认保存' }).click()
  await expect(sheet).toBeHidden()
  await expect(plan).toContainText('待补尾款人民币 700.00')
  await plan.getByRole('link', { name: '旧信笺' }).click()
  await expect(app.getByText('多付 ¥20.00')).toBeVisible()
})

test('records a refund with its consequence and keeps corrected entries in the history', async ({ app }) => {
  await addPlan(app, { name: '银杏邮局', price: '1000', deposit: '300', depositPaid: true })
  await card(app, '银杏邮局').getByRole('link').click()
  await pay(app, app, '记录尾款')
  await app.getByRole('button', { name: /尾款付款/ }).click()
  await app.getByRole('button', { name: '记录退款' }).click()
  const refund = dialog(app, '记录退款')
  await refund.getByLabel('退款金额').fill('100')
  await refund.getByRole('button', { name: '保存退款记录' }).click()
  await expect(refund.getByText('请选择退款之后怎么处理')).toBeVisible()
  await refund.getByText('之后还要补付').click()
  await refund.getByRole('button', { name: '保存退款记录' }).click()
  await expect(refund).toBeHidden()
  await expect(app.getByText('还差 ¥100.00')).toBeVisible()

  await app.getByRole('button', { name: /定金付款/ }).click()
  await app.getByRole('button', { name: /更正金额/ }).click()
  const correction = dialog(app, '更正记录')
  await correction.getByLabel('实付定金').fill('250')
  await correction.getByRole('button', { name: '保存更正' }).click()
  await expect(correction).toBeHidden()
  await expect(app.getByText('还差 ¥50.00')).toBeVisible()

  const { items } = await dumpLedger(app)
  const ledger = items[0]?.ledger as { amount: number; voidedAt: string | null }[]
  expect(ledger.map(({ amount, voidedAt }) => [amount, voidedAt !== null])).toEqual([
    [30000, true],
    [70000, false],
    [10000, false],
    [25000, false],
  ])
})

test('cancels an order without pretending the money came back', async ({ app }) => {
  await addPlan(app, { name: '胡桃夹子舞会', price: '760', deposit: '150', depositPaid: true, deadline: inDays(-3) })
  await card(app, '胡桃夹子舞会').getByRole('link').click()
  await app.getByRole('button', { name: '取消订单' }).click()
  await app.getByRole('alertdialog').getByRole('button', { name: '取消订单' }).click()
  await expect(app.getByText('订单已取消，没有退回的部分仍计入支出')).toBeVisible()
  await openScreen(app, '/')
  await expect(app.getByRole('link', { name: /已逾期金额/ })).toContainText('0')
  await expect(app.getByRole('link', { name: /已付定金/ })).toContainText('¥150.00')
})

test('turns a wish into a plan and a dress in the wardrobe without duplicating it', async ({ app }) => {
  await app.getByRole('link', { name: '心愿单' }).click()
  await app.getByRole('link', { name: '添加心愿' }).last().click()
  await app.getByLabel('裙名').fill('极光邮差')
  await app.getByLabel('参考价').fill('860')
  await saveForm(app)
  await app.getByRole('link', { name: '极光邮差' }).click()
  await app.getByRole('link', { name: '转为定尾计划' }).click()
  // The reference price is only a suggestion until it is taken over.
  await expect(app.getByLabel('商品总价')).toHaveValue('')
  await app.getByRole('button', { name: '填入参考价' }).click()
  await app.getByLabel('约定定金').fill('200')
  await saveForm(app)
  await expect(app.getByRole('heading', { name: '付款进度' })).toBeVisible()

  await app.getByRole('button', { name: '确认收货' }).click()
  const receipt = dialog(app, '确认收货')
  await expect(receipt.getByText('仍会留在定尾计划里')).toBeVisible()
  await receipt.getByRole('button', { name: '确认收货' }).click()
  await expect(receipt).toBeHidden()

  await openScreen(app, '/wardrobe')
  await expect(app.getByRole('link', { name: '极光邮差' })).toHaveCount(1)
  await openScreen(app, '/')
  await expect(card(app, '极光邮差')).toContainText('已入衣橱')
  await openScreen(app, '/wishlist')
  await expect(app.getByRole('link', { name: '极光邮差' })).toHaveCount(0)
  expect((await dumpLedger(app)).items).toHaveLength(1)
})

test('adds a single payment for repeated taps', async ({ app }) => {
  await addPlan(app, { name: '花信风', price: '420', deposit: '100', depositPaid: true })
  await card(app, '花信风').getByRole('button', { name: '记录尾款' }).click()
  const sheet = dialog(app, '记录付款')
  await sheet.getByLabel('实付尾款').fill('50')
  await sheet.getByRole('button', { name: '保存付款记录' }).evaluate((button: HTMLButtonElement) => {
    button.click()
    button.click()
    button.click()
  })
  await expect(sheet).toBeHidden()
  await expect(card(app, '花信风')).toContainText('待补尾款人民币 270.00')
  const { items } = await dumpLedger(app)
  expect(items[0]?.ledger).toHaveLength(2)
})

test('keeps typed input when another tab changed the record first', async ({ app, server }) => {
  await addPlan(app, { name: '星屑温室', price: '898', deposit: '200', depositPaid: true })
  const other = await app.context().newPage()
  await openApp(other, server.url)

  await card(app, '星屑温室').getByRole('button', { name: '记录尾款' }).click()
  const sheet = dialog(app, '记录付款')
  await sheet.getByLabel('实付尾款').fill('500')
  await pay(card(other, '星屑温室'), other, '记录尾款', '198')

  await sheet.getByRole('button', { name: '保存付款记录' }).click()
  await expect(sheet.getByRole('alert')).toContainText('刚在别处更新过')
  await expect(sheet.getByLabel('实付尾款')).toHaveValue('500')
  await expect(sheet.getByText('保存后，尾款付清')).toBeVisible()
  await sheet.getByRole('button', { name: '保存付款记录' }).click()
  await expect(sheet).toBeHidden()

  await expect(other.getByText('已付清')).toBeVisible()

  // The same for the edit form: both changes survive.
  const { items } = await dumpLedger(app)
  const id = String(items[0]?.id)
  await openScreen(app, `/items/${id}/edit`)
  await openScreen(other, `/items/${id}/edit`)
  await app.getByLabel('颜色').fill('墨蓝')
  await other.getByLabel('尺码').fill('S')
  await saveForm(other)
  await expect(other.getByRole('heading', { name: '编辑' })).toBeHidden()
  await saveForm(app)
  await expect(app.getByRole('alert')).toContainText('已合并最新内容')
  await expect(app.getByLabel('颜色')).toHaveValue('墨蓝')
  await expect(app.getByLabel('尺码')).toHaveValue('S')
  await saveForm(app)
  await expect(app.getByRole('heading', { name: '编辑' })).toBeHidden()
  const [saved] = (await dumpLedger(app)).items
  expect(saved).toMatchObject({ color: '墨蓝', size: 'S' })
  expect(saved?.ledger).toHaveLength(3)
  await other.close()
})

test('restores unsaved typing after the app was closed', async ({ app }) => {
  await app.getByRole('link', { name: '添加定尾计划' }).click()
  await app.getByLabel('裙名').fill('写到一半的裙子')
  await app.getByLabel('商品总价').fill('520')
  await app.waitForTimeout(900)
  await app.reload()
  await expect(app.getByText('没有保存的内容')).toBeVisible()
  await expect(app.getByLabel('裙名')).toHaveValue('写到一半的裙子')
  await expect(app.getByLabel('商品总价')).toHaveValue('520')

  await app.getByRole('button', { name: '取消', exact: true }).click()
  await app.getByRole('button', { name: '放弃更改' }).click()
  await expect(app.getByRole('heading', { name: '定尾计划', level: 1 })).toBeVisible()
  await app.getByRole('link', { name: '添加定尾计划' }).click()
  await expect(app.getByLabel('裙名')).toHaveValue('')
})
