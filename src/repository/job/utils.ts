import { JobStatus, ArenaUuid } from '@openforis/arena-core'

export interface JobRow {
  uuid: ArenaUuid
  userUuid: ArenaUuid
  surveyId: number | null
  type: string
  status: JobStatus
  processed: number
  total: number
  props: Record<string, unknown>
  dateCreated: Date
  dateModified: Date
  instanceId: string | null
  // JSON params to rebuild the job in another process (null for jobs inserted before they were stored)
  params: Record<string, unknown> | null
}

export const transformCallbackSafe = (row: any): JobRow | null => {
  if (!row) return null
  return {
    uuid: row.uuid,
    userUuid: row.user_uuid,
    surveyId: row.survey_id,
    type: row.type,
    status: row.status as JobStatus,
    processed: row.processed,
    total: row.total,
    props: row.props || {},
    dateCreated: row.date_created,
    dateModified: row.date_modified,
    instanceId: row.instance_id,
    params: row.params ?? null,
  }
}

export const transformCallback = (row: any): JobRow => transformCallbackSafe(row)!
