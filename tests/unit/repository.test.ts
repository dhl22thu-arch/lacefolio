import { describe, expect, it } from 'vitest'
import { computeFinance } from '@/domain/finance'
import { cancelOrder } from '@/domain/item'
import { recordPayment } from '@/domain/ledger'
import { BALANCE_TARGET, DEPOSIT_TARGET, feeTarget } from '@/domain/types'
import { ConflictError, describeError, isQuotaError } from '@/storage/errors'
import { deleteItem, deleteUnreferencedPhotos, listUnreferencedPhotos } from '@/storage/ledgerRepository'
import { readMeta } from '@/storage/meta'
import { deleteDraft, loadDraft, saveDraft, saveDraftPhoto } from '@/storage/drafts'
import { formFromItem } from '@/domain/form'
import { addItem, change, dump, makePhoto, openDevice } from '../support/device'
import { context, makeFee, makeItem, NOW, pay, payDeposit, TODAY, yuan } from '../support/factories'

describe('saving records', () => {
  it('stores a plan with its first payment in one step', async () => {
    const db = openDevice()
    const stored = await addItem(db, payDeposit(makeItem(), yuan(300)))
    expect(stored).toMatchObject({ revision: 1, createdRevision: 1 })
    expect(await db.items.get(stored.id)).toEqual(stored)
    expect(await readMeta(db, 'ledger')).toEqual({ revision: 1 })
  })

  it('acceptance 13: a repeated save creates one record', async () => {
    const db = openDevice()
    const item = makeItem()
    const [first, second] = await Promise.all([addItem(db, item), addItem(db, item)])
    expect(second).toEqual(first)
    expect(await db.items.count()).toBe(1)
    expect((await readMeta(db, 'ledger')).revision).toBe(1)
  })

  it('acceptance 13: repeated taps and retries add one transaction', async () => {
    const db = openDevice()
    const item = await addItem(db, makeItem())
    const operation = context()
    const save = () =>
      change(
        db,
        item,
        (current) => recordPayment(current, { target: BALANCE_TARGET, amount: yuan(700), date: TODAY, note: '' }, operation),
        { operationId: operation.operationId },
      )
    await Promise.all([save(), save(), save()])
    // A late retry with the outdated revision is recognised too.
    await save()
    const stored = await db.items.get(item.id)
    expect(stored?.ledger).toHaveLength(1)
    expect(computeFinance(stored!).balance.open).toBe(0)
  })

  it('refuses invalid records and leaves the database untouched', async () => {
    const db = openDevice()
    const item = await addItem(db, makeItem())
    const before = await dump(db)
    await expect(addItem(db, makeItem({ deposit: yuan(5000) }))).rejects.toMatchObject({ code: 'DEPOSIT_EXCEEDS_PRICE' })
    await expect(change(db, item, (current) => ({ ...current, name: '' }))).rejects.toMatchObject({ code: 'NAME_REQUIRED' })
    expect(await dump(db)).toEqual(before)
  })

  it('blocks removing a fee that has payments', async () => {
    const db = openDevice()
    const fee = makeFee('SEPARATE', yuan(30))
    const item = await addItem(db, pay(makeItem({ fees: [fee] }), feeTarget(fee.id), yuan(30)))
    await expect(change(db, item, (current) => ({ ...current, fees: [] }))).rejects.toMatchObject({ code: 'FEE_HAS_ENTRIES' })
  })

  it('does not count a save without changes', async () => {
    const db = openDevice()
    const item = await addItem(db, makeItem())
    expect(await change(db, item, (current) => ({ ...current }))).toEqual(item)
    expect((await readMeta(db, 'ledger')).revision).toBe(1)
  })
})

describe('acceptance 13: two tabs', () => {
  it('rejects the outdated save and returns the latest record', async () => {
    const db = openDevice()
    const item = await addItem(db, makeItem())
    const latest = await change(db, item, (current) => ({ ...current, price: yuan(1200) }))
    const attempt = change(db, item, (current) => ({ ...current, name: '另一个标签页的修改' }))
    await expect(attempt).rejects.toBeInstanceOf(ConflictError)
    await expect(attempt).rejects.toMatchObject({ latest })
    expect(await db.items.get(item.id)).toEqual(latest)
  })

  it('reports a record that was deleted elsewhere', async () => {
    const db = openDevice()
    const item = await addItem(db, makeItem())
    await deleteItem(db, { id: item.id, expectedRevision: item.revision })
    await expect(change(db, item, (current) => current)).rejects.toMatchObject({ latest: null })
  })

  it('does not delete a record that changed after it was shown', async () => {
    const db = openDevice()
    const item = await addItem(db, makeItem())
    await change(db, item, (current) => payDeposit(current, yuan(300)))
    await expect(deleteItem(db, { id: item.id, expectedRevision: item.revision })).rejects.toBeInstanceOf(ConflictError)
    expect(await db.items.count()).toBe(1)
  })
})

describe('photos', () => {
  it('stores image, thumbnail and metadata together with the record', async () => {
    const db = openDevice()
    const photo = await makePhoto(1)
    const unused = await makePhoto(2)
    await addItem(db, makeItem({ photoIds: [photo.meta.id] }), [photo, unused])
    expect(await db.photos.toArray()).toEqual([{ ...photo.meta, revision: 1 }])
    expect(new Uint8Array((await db.photoFiles.get(photo.meta.id))!.bytes)).toEqual(new Uint8Array(photo.bytes))
    expect(await db.thumbnails.count()).toBe(1)
  })

  it('keeps a shared photo until its last record is gone', async () => {
    const db = openDevice()
    const photo = await makePhoto(1)
    const first = await addItem(db, makeItem({ photoIds: [photo.meta.id] }), [photo])
    const second = await addItem(db, makeItem({ photoIds: [photo.meta.id] }))
    await deleteItem(db, { id: first.id, expectedRevision: first.revision })
    expect(await db.photos.count()).toBe(1)
    await change(db, second, (current) => ({ ...current, photoIds: [] }))
    expect(await db.photos.count()).toBe(0)
    expect(await db.photoFiles.count()).toBe(0)
    expect(await db.thumbnails.count()).toBe(0)
    expect((await db.tombstones.toArray()).map((entry) => entry.key).sort()).toEqual(
      [`item:${first.id}`, `photo:${photo.meta.id}`].sort(),
    )
  })

  it('replaces a photo by id without touching the old bytes of other records', async () => {
    const db = openDevice()
    const [old, replacement] = [await makePhoto(1), await makePhoto(2)]
    const item = await addItem(db, makeItem({ photoIds: [old.meta.id] }), [old])
    await change(db, item, (current) => ({ ...current, photoIds: [replacement.meta.id] }), { photos: [replacement] })
    expect((await db.photos.toArray()).map((photo) => photo.id)).toEqual([replacement.meta.id])
  })

  it('lists and removes photos without a record only when asked', async () => {
    const db = openDevice()
    const [used, unused] = [await makePhoto(1), await makePhoto(2)]
    await addItem(db, makeItem({ photoIds: [used.meta.id, unused.meta.id] }), [used, unused])
    const [item] = await db.items.toArray()
    await db.items.put({ ...item!, photoIds: [used.meta.id] })
    expect((await listUnreferencedPhotos(db)).map((photo) => photo.id)).toEqual([unused.meta.id])
    await deleteUnreferencedPhotos(db, [unused.meta.id, used.meta.id])
    expect((await db.photos.toArray()).map((photo) => photo.id)).toEqual([used.meta.id])
  })
})

describe('acceptance 18: insufficient storage', () => {
  it('rolls back the record when its photo does not fit', async () => {
    const db = openDevice()
    const item = await addItem(db, makeItem())
    const before = await dump(db)
    db.photoFiles.hook('creating', () => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError')
    })
    const photo = await makePhoto(1)
    const attempt = change(
      db,
      item,
      (current) => ({ ...cancelOrder(current, TODAY), photoIds: [photo.meta.id] }),
      { photos: [photo] },
    )
    const error = await attempt.catch((reason: unknown) => reason)
    expect(isQuotaError(error)).toBe(true)
    expect(describeError(error)).toContain('存储空间不足')
    expect(await dump(db)).toEqual(before)
  })
})

describe('drafts', () => {
  it('survive on their own and never touch the ledger', async () => {
    const db = openDevice()
    const form = formFromItem(makeItem({ name: '没写完' }), TODAY)
    const photo = await makePhoto(1)
    await saveDraft(db, { key: 'new-plan', form, base: form, baseRevision: null, itemId: 'item-x', savedAt: NOW })
    await saveDraftPhoto(db, { id: photo.meta.id, draftKey: 'new-plan', ...photo })
    const loaded = await loadDraft(db, 'new-plan')
    expect(loaded?.draft.form.name).toBe('没写完')
    expect(loaded?.photos).toHaveLength(1)
    expect((await readMeta(db, 'ledger')).revision).toBe(0)
    await deleteDraft(db, 'new-plan')
    expect(await loadDraft(db, 'new-plan')).toBeNull()
    expect(await db.draftPhotos.count()).toBe(0)
  })
})

describe('error messages', () => {
  it('are specific, Chinese and free of technical details', async () => {
    const db = openDevice()
    const item = await addItem(db, makeItem())
    const domain = await change(db, item, (current) =>
      recordPayment(current, { target: DEPOSIT_TARGET, amount: 0, date: TODAY, note: '' }, context()),
    ).catch(describeError)
    expect(domain).toBe('金额必须大于 0')
    expect(describeError(new ConflictError(null))).toContain('已在别处删除')
    expect(describeError(new TypeError('x is undefined'))).not.toContain('undefined')
  })
})
