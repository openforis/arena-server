import { ArenaRecord, ArenaUuid } from '@openforis/arena-core'

import { BaseProtocol, DB, SqlSelectBuilder, TableRecord, TableSurvey } from '../../db'
import { dbTransformCallback } from './transformCallback'

const buildRecordFetchSql = (surveyId: number, whereConditionBuilder: (tableRecord: TableRecord) => string): string => {
  const tableRecord = new TableRecord(surveyId)
  const tableSurvey = new TableSurvey()

  const whereCondition = whereConditionBuilder(tableRecord)

  const surveySql = new SqlSelectBuilder()
    .select(`${tableSurvey.uuid} AS survey_uuid`)
    .from(tableSurvey)
    .where(`${tableSurvey.id} = $/surveyId/`)
    .build()

  const recordSql = new SqlSelectBuilder()
    .select(
      tableRecord.uuid,
      tableRecord.ownerUuid,
      tableRecord.step,
      tableRecord.cycle,
      tableRecord.dateCreated,
      tableRecord.preview,
      tableRecord.validation,
      `(${surveySql})`
    )
    .from(tableRecord)
    .where(whereCondition)
    .build()
  return recordSql
}

export const get = (
  options: {
    recordUuid: ArenaUuid
    surveyId: number
  },
  client: BaseProtocol = DB
): Promise<ArenaRecord> => {
  if (!('recordUuid' in options) || !('surveyId' in options))
    return Promise.reject(new Error(`missingParams: recordUuid or surveyId is missing`))
  const { recordUuid, surveyId } = options
  const sql = buildRecordFetchSql(surveyId, (tableRecord: TableRecord) => `${tableRecord.uuid} = $/recordUuid/`)
  return client.one(sql, { surveyId, recordUuid }, (row) => dbTransformCallback({ surveyId, row }))
}

export const getManyByUuids = (
  { surveyId, uuids }: { surveyId: number; uuids: ArenaUuid[] },
  client: BaseProtocol = DB
): Promise<ArenaRecord[]> => {
  if (uuids === null || uuids === undefined || !surveyId) {
    return Promise.reject(new Error(`missingParams: uuids or surveyId is missing`))
  }
  if (uuids.length === 0) {
    return Promise.resolve([])
  }
  const sql = buildRecordFetchSql(surveyId, (tableRecord: TableRecord) => `${tableRecord.uuid} = ANY($/uuids/::uuid[])`)
  return client.map(sql, { surveyId, uuids }, (row) => dbTransformCallback({ surveyId, row }))
}
