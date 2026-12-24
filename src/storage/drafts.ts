import type { DraftPhoto, FormDraft, LacefolioDatabase } from './db'

/**
 * Drafts protect typing against reloads: iOS regularly discards web apps in the background.
 * They are not part of the ledger, so they neither change its revision nor enter backups.
 */

export async function loadDraft(
  db: LacefolioDatabase,
  key: string,
): Promise<{ draft: FormDraft; photos: DraftPhoto[] } | null> {
  const draft = await db.drafts.get(key)
  if (!draft) return null
  return { draft, photos: await db.draftPhotos.where('draftKey').equals(key).toArray() }
}

export async function saveDraft(db: LacefolioDatabase, draft: FormDraft): Promise<void> {
  await db.drafts.put(JSON.parse(JSON.stringify(draft)) as FormDraft)
}

export async function saveDraftPhoto(db: LacefolioDatabase, photo: DraftPhoto): Promise<void> {
  await db.draftPhotos.put(photo)
}

export async function deleteDraft(db: LacefolioDatabase, key: string): Promise<void> {
  await db.transaction('rw', [db.drafts, db.draftPhotos], async () => {
    await db.drafts.delete(key)
    await db.draftPhotos.where('draftKey').equals(key).delete()
  })
}
