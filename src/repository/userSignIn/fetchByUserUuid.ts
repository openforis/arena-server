import { BaseProtocol, DB, TableUserSignIn } from '../../db'
import { UserSignIn } from '../../model'
import type { ArenaUuid } from '@openforis/arena-core'

/**
 * Fetches the latest sign-ins of a user, the most recent first.
 */
export const fetchByUserUuid = (
  params: { userUuid: ArenaUuid; limit: number },
  client: BaseProtocol = DB
): Promise<UserSignIn[]> => {
  const { userUuid, limit } = params
  const table = new TableUserSignIn()
  return client.map(
    `SELECT ${table.columns.map((column) => column.columnName).join(', ')}
    FROM ${table.nameQualified}
    WHERE ${table.userUuid.columnName} = $/userUuid/
    ORDER BY ${table.dateCreated.columnName} DESC, ${table.id.columnName} DESC
    LIMIT $/limit/`,
    { userUuid, limit },
    (row) => ({
      id: String(row.id),
      dateCreated: row.date_created,
      authProvider: row.auth_provider,
      appInfo: row.app_info,
      ipAddress: row.ip_address,
      country: row.country,
      userAgent: row.user_agent,
    })
  )
}
