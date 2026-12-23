import { BaseProtocol, DB, SqlUpdateBuilder, TableJob } from '../../db'
import type { ArenaUuid } from '@openforis/arena-core'

/**
 * Updates a job's processed/total counters, so polling from any dyno reflects current progress.
 *
 * @param params - Job UUID, processed items count and total items count
 * @param client - Database client
 */
export const updateProgress = async (
  params: { uuid: ArenaUuid; processed: number; total: number },
  client: BaseProtocol = DB
): Promise<void> => {
  const { uuid, processed, total } = params
  const table = new TableJob()

  const sql = new SqlUpdateBuilder()
    .update(table)
    .set(table.processed, '$/processed/')
    .set(table.total, '$/total/')
    .set(table.dateModified, `(now() AT TIME ZONE 'UTC')`)
    .where(`${table.uuid} = $/uuid/`)
    .build()

  await client.none(sql, { uuid, processed, total })
}
