import { ArenaUserGroup, ArenaUuid } from '@openforis/arena-core'
import { BaseProtocol, DB, DBs, SqlDeleteBuilder, TableUserGroup } from '../../db'

export const deleteItem = (params: { uuid: ArenaUuid }, client: BaseProtocol = DB): Promise<ArenaUserGroup | null> => {
  const { uuid } = params
  const table = new TableUserGroup()
  const values = { [table.uuid.columnName]: uuid }

  const sql = new SqlDeleteBuilder()
    .deleteFrom(table)
    .where(values)
    .returning(...table.summaryColumns)
    .build()

  return client.oneOrNone<ArenaUserGroup>(sql, values, (row) => DBs.transformCallback({ row }))
}
