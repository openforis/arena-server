import { JobStatus, ArenaUuid } from '@openforis/arena-core'

import { BaseProtocol, DB, SqlUpdateBuilder, TableJob } from '../../db'
import { JobRow, transformCallbackSafe } from './utils'

/**
 * Sets a job as canceled if it is still pending (not claimed yet by a process); returns null otherwise.
 *
 * @param uuid - Job UUID
 * @param client - Database client
 */
export const cancelPending = async (uuid: ArenaUuid, client: BaseProtocol = DB): Promise<JobRow | null> => {
  const table = new TableJob()

  const sql = new SqlUpdateBuilder()
    .update(table)
    .set(table.status, '$/canceled/')
    .set(table.dateModified, `(now() AT TIME ZONE 'UTC')`)
    .where(`${table.uuid} = $/uuid/ AND ${table.status} = $/pending/`)
    .returning(...table.columns)
    .build()

  const row = await client.oneOrNone(sql, { uuid, canceled: JobStatus.canceled, pending: JobStatus.pending })
  return transformCallbackSafe(row)
}
