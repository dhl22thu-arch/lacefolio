import type { Page } from '@playwright/test'
import { addPlan, card, dumpLedger, openScreen, saveForm } from './support/actions'
import { drawJpeg, withOrientation } from './support/jpeg'
import { expect, test } from './support/test'

/** Size and two sample colours of the only stored photo, decoded by the browser. */
async function readStoredPhoto(page: Page) {
  return page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('lacefolio')
      request.onsuccess = () => resolve(request.result)
    })
    const [file] = await new Promise<{ bytes: ArrayBuffer }[]>((resolve) => {
      const request = database.transaction('photoFiles').objectStore('photoFiles').getAll()
      request.onsuccess = () => resolve(request.result as { bytes: ArrayBuffer }[])
    })
    database.close()
    if (!file) throw new Error('no photo stored')
    const bitmap = await createImageBitmap(new Blob([file.bytes], { type: 'image/jpeg' }))
    const canvas = Object.assign(document.createElement('canvas'), { width: bitmap.width, height: bitmap.height })
    const context = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D
    context.drawImage(bitmap, 0, 0)
    const colorAt = (x: number, y: number) => {
      const [red = 0, , blue = 0] = context.getImageData(x, y, 1, 1).data
      return red > blue ? 'red' : 'blue'
    }
    const { width, height } = bitmap
    return {
      width,
      height,
      top: colorAt(width / 2, height * 0.1),
      bottom: colorAt(width / 2, height * 0.9),
      hasExif: new TextDecoder('latin1').decode(file.bytes.slice(0, 400)).includes('Exif'),
    }
  })
}

test('stores a rotated camera photo upright, reduced and without its metadata', async ({ app }) => {
  const photo = withOrientation(await drawJpeg(app, 3000, 1500), 6)
  await app.getByRole('link', { name: '心愿单' }).click()
  await app.getByRole('link', { name: '添加心愿' }).last().click()
  await app.getByLabel('裙名').fill('拍歪了的裙子')
  await app.locator('input[type=file]').setInputFiles({ name: 'IMG_0001.jpg', mimeType: 'image/jpeg', buffer: photo })
  await expect(app.getByRole('button', { name: '管理第 1 张照片' })).toBeVisible()
  await saveForm(app)
  await expect(app.getByRole('link', { name: '拍歪了的裙子' })).toBeVisible()
  expect(await readStoredPhoto(app)).toEqual({ width: 1024, height: 2048, top: 'red', bottom: 'blue', hasExif: false })

  await app.getByRole('link', { name: '拍歪了的裙子' }).click()
  await app.getByRole('button', { name: '查看第 1 张照片，共 1 张' }).click()
  const viewer = app.getByRole('dialog', { name: '查看照片' })
  await expect(viewer.getByRole('img', { name: '拍歪了的裙子' })).toBeVisible()
  await viewer.getByRole('button', { name: '关闭' }).click()
  await expect(viewer).toBeHidden()
})

test('explains unreadable files and keeps the rest of the form', async ({ app }) => {
  await app.getByRole('link', { name: '心愿单' }).click()
  await app.getByRole('link', { name: '添加心愿' }).last().click()
  await app.getByLabel('裙名').fill('没有照片的裙子')
  await app
    .locator('input[type=file]')
    .setInputFiles({ name: 'broken.heic', mimeType: 'image/heic', buffer: Buffer.from('not an image') })
  await expect(app.getByRole('alert')).toContainText('无法读取这张图片')
  await expect(app.getByLabel('裙名')).toHaveValue('没有照片的裙子')
  await saveForm(app)
  await expect(app.getByRole('link', { name: '没有照片的裙子' })).toBeVisible()
})

test('keeps the ledger intact when there is no space left for a photo', async ({ app }) => {
  await addPlan(app, { name: '原来的裙子', price: '500', deposit: '100', depositPaid: true })
  const before = await dumpLedger(app)
  await app.evaluate(() => {
    const original = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<typeof original>) {
      if (this.name === 'photoFiles') throw new DOMException('full', 'QuotaExceededError')
      return original.apply(this, args)
    }
    const add = IDBObjectStore.prototype.add
    IDBObjectStore.prototype.add = function (this: IDBObjectStore, ...args: Parameters<typeof add>) {
      if (this.name === 'photoFiles') throw new DOMException('full', 'QuotaExceededError')
      return add.apply(this, args)
    }
  })
  await openScreen(app, '/new/wish')
  await app.getByLabel('裙名').fill('放不下的裙子')
  await app
    .locator('input[type=file]')
    .setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: await drawJpeg(app, 300, 400) })
  await expect(app.getByRole('button', { name: '管理第 1 张照片' })).toBeVisible()
  await saveForm(app)
  await expect(app.getByRole('alert')).toContainText('存储空间不足')
  await expect(app.getByLabel('裙名')).toHaveValue('放不下的裙子')
  expect(await dumpLedger(app)).toEqual(before)
})

test('replaces and removes photos without touching a photo that another record still uses', async ({ app }) => {
  await app.getByRole('link', { name: '我的衣橱' }).click()
  await app.getByRole('link', { name: '添加到衣橱' }).last().click()
  await app.getByLabel('裙名').fill('同款')
  await app
    .locator('input[type=file]')
    .setInputFiles({ name: 'a.jpg', mimeType: 'image/jpeg', buffer: await drawJpeg(app, 300, 400) })
  await expect(app.getByRole('button', { name: '管理第 1 张照片' })).toBeVisible()
  await saveForm(app)
  await app.getByRole('link', { name: '同款' }).click()
  await app.getByRole('button', { name: /再买一件/ }).click()
  await app.getByText('无定金').click()
  await app.getByLabel('商品总价').fill('300')
  await saveForm(app)
  await expect.poll(async () => (await dumpLedger(app)).items.length).toBe(2)
  expect((await dumpLedger(app)).photos).toHaveLength(1)

  // The copy lets go of the shared photo; the first record keeps it.
  await openScreen(app, '/')
  await card(app, '同款').getByRole('link').click()
  await app.getByRole('link', { name: '编辑' }).click()
  await app.getByRole('button', { name: '管理第 1 张照片' }).click()
  await app.getByRole('button', { name: '移除' }).click()
  await saveForm(app)
  await expect(app.getByRole('heading', { name: '裙子详情' })).toBeVisible()
  expect((await dumpLedger(app)).photos).toHaveLength(1)

  // Once no record uses it, it is gone as well.
  await openScreen(app, '/wardrobe')
  await app.getByRole('link', { name: '同款' }).click()
  await app.getByRole('button', { name: '删除记录' }).click()
  await app.getByRole('alertdialog').getByRole('button', { name: '删除' }).click()
  await expect.poll(async () => (await dumpLedger(app)).photos.length).toBe(0)
})
