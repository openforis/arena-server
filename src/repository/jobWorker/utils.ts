export interface JobWorkerRow {
  instanceId: string
  concurrency: number
  runningJobs: number
  dateCreated: Date
  dateHeartbeat: Date
}

export const transformCallback = (row: any): JobWorkerRow => ({
  instanceId: row.instance_id,
  concurrency: row.concurrency,
  runningJobs: row.running_jobs,
  dateCreated: row.date_created,
  dateHeartbeat: row.date_heartbeat,
})
