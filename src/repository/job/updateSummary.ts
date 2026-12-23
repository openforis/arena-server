import { BaseProtocol, DB, SqlUpdateBuilder, TableJob } from '../../db'
import type { ArenaUuid } from '@openforis/arena-core'

/**
 * Stores the last serialized summary of a job (inner jobs, errors, result) in props.summary,
 * so it can be read by a process other than the one running the job.
 *
 * @param params - Job UUID and summary
 * @param client - Database client
 */
export const updateSummary = async (
  params: { uuid: ArenaUuid; summary: Record<string, unknown> },
  client: BaseProtocol = DB
): Promise<void> => {
  const { uuid, summary } = params
  const table = new TableJob()

  const sql = new SqlUpdateBuilder()
    .update(table)
    .set(table.props, `${table.props} || jsonb_build_object('summary', $/summary/::jsonb)`)
    .set(table.dateModified, `(now() AT TIME ZONE 'UTC')`)
    .where(`${table.uuid} = $/uuid/`)
    .build()

  await client.none(sql, { uuid, summary })
}
