import { JobStatus } from '@openforis/arena-core'

import { BaseProtocol, DB, TableJob } from '../../db'
import { JobRow, transformCallbackSafe } from './utils'

// serializes the claims of all the processes: the conditions read other rows, that row locks don't protect
const claimLockKey = 'job-claim'

/**
 * Claims the next runnable pending job, setting it as running by the given process instance; returns null if none.
 * Cluster-wide rules: one running job per user, one per survey, one job without survey at a time;
 * jobs without survey first, then by creation date.
 *
 * @param params - The instance id of the process that will run the job
 * @param client - Database client (a transaction is opened if it is not one already)
 */
export const claimNext = (params: { instanceId: string }, client: BaseProtocol = DB): Promise<JobRow | null> => {
  const { instanceId } = params
  const table = new TableJob()
  const jobTable = table.nameQualified
  const { pending, running } = JobStatus

  return client.tx(async (tx) => {
    await tx.one(`SELECT pg_advisory_xact_lock(hashtext($/claimLockKey/))`, { claimLockKey })

    const row = await tx.oneOrNone(
      `UPDATE ${table}
      SET ${table.status.columnName} = $/running/,
        ${table.instanceId.columnName} = $/instanceId/,
        ${table.dateModified.columnName} = (now() AT TIME ZONE 'UTC')
      WHERE ${table.uuid} = (
        SELECT pending_job.uuid FROM ${jobTable} pending_job
        WHERE pending_job.status = $/pending/
          AND NOT EXISTS (
            SELECT 1 FROM ${jobTable} running_job
            WHERE running_job.status = $/running/ AND running_job.user_uuid = pending_job.user_uuid
          )
          AND (pending_job.survey_id IS NULL OR NOT EXISTS (
            SELECT 1 FROM ${jobTable} running_job
            WHERE running_job.status = $/running/ AND running_job.survey_id = pending_job.survey_id
          ))
          AND (pending_job.survey_id IS NOT NULL OR NOT EXISTS (
            SELECT 1 FROM ${jobTable} running_job
            WHERE running_job.status = $/running/ AND running_job.survey_id IS NULL
          ))
        ORDER BY (pending_job.survey_id IS NULL) DESC, pending_job.date_created
        LIMIT 1
      )
      RETURNING ${table.columns.join(', ')}`,
      { pending, running, instanceId }
    )
    return transformCallbackSafe(row)
  })
}
