import { SCHEMA_VERSION } from './format'

/**
 * Upgrades documents written by older releases, one version at a time.
 *
 * When the schema changes: raise SCHEMA_VERSION and add `[oldVersion]: (raw) => newRaw`.
 * Migrated data still goes through full validation afterwards.
 */
export type Migration = (raw: Record<string, unknown>) => Record<string, unknown>

export const MIGRATIONS: Record<number, Migration> = {}

export function migrate(
  raw: Record<string, unknown>,
  fromVersion: number,
  toVersion = SCHEMA_VERSION,
  migrations = MIGRATIONS,
): Record<string, unknown> {
  let document = raw
  for (let version = fromVersion; version < toVersion; version += 1) {
    const step = migrations[version]
    if (!step) throw new Error(`Missing migration from schema version ${version}`)
    document = { ...step(document), schemaVersion: version + 1 }
  }
  return document
}
