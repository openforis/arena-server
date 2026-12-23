import { ArenaUserGroup, ArenaUuid } from '@openforis/arena-core'
import { BaseProtocol, DB, DBs, TableUserGroup } from '../../db'
import { SqlUpdateBuilder } from '../../db/sql'

const dateModifiedNow = "(now() AT TIME ZONE 'UTC')"

// Full props replace.
export const update = (
  params: { uuid: ArenaUuid; props: ArenaUserGroup['props'] },
  client: BaseProtocol = DB
): Promise<ArenaUserGroup> => {
  const { uuid, props } = params
  const table = new TableUserGroup()

  const sql = new SqlUpdateBuilder()
    .update(table)
    .set(table.props, '$1::jsonb')
    .set(table.dateModified, dateModifiedNow)
    .where(`${table.uuid} = $2`)
    .returning(...table.summaryColumns)
    .build()

  return client.one<ArenaUserGroup>(sql, [props, uuid], (row) => DBs.transformCallback({ row }))
}

// Partial props merge.
export const updateProps = (
  params: { uuid: ArenaUuid; props: Partial<ArenaUserGroup['props']> },
  client: BaseProtocol = DB
): Promise<ArenaUserGroup> => {
  const { uuid, props } = params
  const table = new TableUserGroup()

  const sql = new SqlUpdateBuilder()
    .update(table)
    .set(table.props, `${table.props} || $1::jsonb`)
    .set(table.dateModified, dateModifiedNow)
    .where(`${table.uuid} = $2`)
    .returning(...table.summaryColumns)
    .build()

  return client.one<ArenaUserGroup>(sql, [props, uuid], (row) => DBs.transformCallback({ row }))
}

// Removes a (deleted) group from the readable groups of the other groups of the survey.
export const removeReadableGroupUuid = (
  params: { surveyUuid: ArenaUuid; groupUuid: ArenaUuid },
  client: BaseProtocol = DB
): Promise<null> => {
  const { surveyUuid, groupUuid } = params
  const table = new TableUserGroup()
  const readableGroupUuidsPath = `${table.props} -> 'readableGroupUuids'`

  const sql = new SqlUpdateBuilder()
    .update(table)
    .set(
      table.props,
      `jsonb_set(${table.props}, '{readableGroupUuids}', COALESCE(
        (SELECT jsonb_agg(item) FROM jsonb_array_elements(${readableGroupUuidsPath}) AS item WHERE item <> to_jsonb($1::text)),
        '[]'::jsonb
      ))`
    )
    .set(table.dateModified, dateModifiedNow)
    .where(
      `${table.surveyUuid} = $2 AND jsonb_typeof(${readableGroupUuidsPath}) = 'array' AND ${readableGroupUuidsPath} ? $1`
    )
    .build()

  return client.none(sql, [groupUuid, surveyUuid])
}
