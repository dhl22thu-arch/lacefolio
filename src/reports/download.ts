import { deviceTimeZone, localDateInZone } from '@/domain/dates'
import type { ItemView } from '@/domain/selectors'
import { downloadFile } from '@/shared/share'
import { buildItemsCsv, buildLedgerCsv } from './csv'

export type CsvReport = 'items' | 'ledger'

/** Saves a readable table. File names say nothing about the contents, like those of backups. */
export function downloadCsv(report: CsvReport, views: ItemView[]): void {
  const day = localDateInZone(new Date(), deviceTimeZone())
  const name = report === 'items' ? `Lacefolio_Records_${day}.csv` : `Lacefolio_Payments_${day}.csv`
  const text = report === 'items' ? buildItemsCsv(views) : buildLedgerCsv(views)
  downloadFile(new File([text], name, { type: 'text/csv' }))
}
