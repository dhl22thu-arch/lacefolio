import { SHOP_DEFAULTS } from '@/domain/item'
import { SCHEMA_VERSION } from './format'
import { isRaw, type Raw } from './validate'

/**
 * Upgrades documents written by older releases, one version at a time.
 *
 * When the schema changes: raise SCHEMA_VERSION and add `[oldVersion]: (raw) => newRaw`.
 * Migrated data still goes through full validation afterwards.
 */
export type Migration = (raw: Raw) => Raw

export const MIGRATIONS: Record<number, Migration> = {
  1: (raw) => mapItems(raw, (item) => ({ ...SHOP_DEFAULTS, ...item })),
}

/** Leaves anything malformed as it is: validation follows and can name the problem. */
function mapItems(raw: Raw, change: (item: Raw) => Raw): Raw {
  const { data } = raw
  if (!isRaw(data) || !Array.isArray(data.items)) return raw
  return { ...raw, data: { ...data, items: data.items.map((item) => (isRaw(item) ? change(item) : item)) } }
}

export function migrate(raw: Raw, fromVersion: number, toVersion = SCHEMA_VERSION, migrations = MIGRATIONS): Raw {
  let document = raw
  for (let version = fromVersion; version < toVersion; version += 1) {
    const step = migrations[version]
    if (!step) throw new Error(`Missing migration from schema version ${version}`)
    document = { ...step(document), schemaVersion: version + 1 }
  }
  return document
}
