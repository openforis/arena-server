import { BaseProtocol, DB, TableJobWorker } from '../../db'
import { JobWorkerRow, transformCallback } from './utils'

/**
 * Inserts or updates the heartbeat of a job worker process.
 *
 * @param params - Instance id, max running jobs and running jobs of the worker
 * @param client - Database client
 */
const upsert = async (
  params: { instanceId: string; concurrency: number; runningJobs: number },
  client: BaseProtocol = DB
): Promise<JobWorkerRow> => {
  const table = new TableJobWorker()
  const row = await client.one(
    `INSERT INTO ${table.nameQualified}
      (${table.instanceId.columnName}, ${table.concurrency.columnName}, ${table.runningJobs.columnName})
    VALUES ($/instanceId/, $/concurrency/, $/runningJobs/)
    ON CONFLICT (${table.instanceId.columnName}) DO UPDATE SET
      ${table.concurrency.columnName} = EXCLUDED.${table.concurrency.columnName},
      ${table.runningJobs.columnName} = EXCLUDED.${table.runningJobs.columnName},
      ${table.dateHeartbeat.columnName} = (now() AT TIME ZONE 'UTC')
    RETURNING *`,
    params
  )
  return transformCallback(row)
}

/**
 * Deletes the row of a job worker process (on shutdown).
 *
 * @param instanceId - Instance id of the worker
 * @param client - Database client
 */
const deleteByInstanceId = async (instanceId: string, client: BaseProtocol = DB): Promise<void> => {
  const table = new TableJobWorker()
  await client.none(`DELETE FROM ${table.nameQualified} WHERE ${table.instanceId.columnName} = $/instanceId/`, {
    instanceId,
  })
}

/**
 * Returns the job worker processes with a heartbeat in the last maxAgeSeconds seconds.
 *
 * @param params - Max age of the last heartbeat, in seconds
 * @param client - Database client
 */
const fetchAlive = async (params: { maxAgeSeconds: number }, client: BaseProtocol = DB): Promise<JobWorkerRow[]> => {
  const table = new TableJobWorker()
  const rows = await client.any(
    `SELECT * FROM ${table.nameQualified}
    WHERE ${table.dateHeartbeat.columnName} >= (now() AT TIME ZONE 'UTC') - make_interval(secs => $/maxAgeSeconds/)
    ORDER BY ${table.instanceId.columnName}`,
    params
  )
  return rows.map(transformCallback)
}

export const JobWorkerRepository = {
  upsert,
  deleteByInstanceId,
  fetchAlive,
}

export type { JobWorkerRow } from './utils'
