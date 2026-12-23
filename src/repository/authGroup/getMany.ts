import { Objects, ArenaUserAuthGroup, ArenaUuid } from '@openforis/arena-core'
import { BaseProtocol, DB, SqlJoinBuilder, SqlSelectBuilder, TableAuthGroup, TableAuthGroupUser } from '../../db'

export const getMany = (options: { userUuid: ArenaUuid }, client: BaseProtocol = DB): Promise<ArenaUserAuthGroup[]> => {
  if (!('userUuid' in options)) throw new Error(`missingParams, ${JSON.stringify(options)}`)
  const { userUuid } = options

  const tableAuthGroup = new TableAuthGroup()
  const tableAuthGroupUser = new TableAuthGroupUser()

  const joinClause = new SqlJoinBuilder()
    .join(tableAuthGroup)
    .on(`${tableAuthGroup.uuid} = ${tableAuthGroupUser.groupUuid}`)

  const sql = new SqlSelectBuilder()
    .select(
      tableAuthGroup.uuid,
      tableAuthGroup.surveyUuid,
      tableAuthGroup.name,
      tableAuthGroup.permissions,
      tableAuthGroup.recordSteps,
      tableAuthGroupUser.props
    )
    .from(tableAuthGroupUser)
    .join(joinClause)
    .where(`${tableAuthGroupUser.userUuid} = $1`)
    .build()

  return client.map<ArenaUserAuthGroup>(sql, [userUuid], (row) => Objects.camelize(row, { limitToLevel: 1 }))
}
