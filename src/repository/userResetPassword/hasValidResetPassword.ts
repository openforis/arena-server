import { BaseProtocol, DB, SqlSelectBuilder, TableUserResetPassword } from '../../db'
import type { ArenaUuid } from '@openforis/arena-core'

export const hasValidResetPassword = (
  options: { userUuid: ArenaUuid },
  client: BaseProtocol = DB
): Promise<boolean> => {
  if (!('userUuid' in options)) throw new Error(`missingParams, ${JSON.stringify(options)}`)
  const { userUuid } = options
  const table = new TableUserResetPassword()

  const expiredCondition = `date_created < NOW() - INTERVAL '168 HOURS'`
  const sql = new SqlSelectBuilder()
    .select(`COUNT(*) > 0 as result`)
    .from(table)
    .where(`${table.userUuid} = $1 AND NOT ${expiredCondition}`)
    .build()

  return client.one<boolean>(sql, [userUuid], ({ result }) => result)
}
