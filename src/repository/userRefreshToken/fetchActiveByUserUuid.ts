import { ArenaUserAuthRefreshToken, ArenaUuid } from '@openforis/arena-core'

import { BaseProtocol, DB, DBs, TableUserRefreshToken } from '../../db'

/**
 * Fetches the valid (not revoked nor expired) refresh tokens of a user, the most recently created first.
 */
export const fetchActiveByUserUuid = (
  userUuid: ArenaUuid,
  client: BaseProtocol = DB
): Promise<ArenaUserAuthRefreshToken[]> => {
  const table = new TableUserRefreshToken()
  return client.map<ArenaUserAuthRefreshToken>(
    `SELECT * FROM ${table.nameQualified}
    WHERE ${table.userUuid.columnName} = $/userUuid/ AND ${table.revoked.columnName} = FALSE
      AND ${table.expiresAt.columnName} > NOW()
    ORDER BY ${table.dateCreated.columnName} DESC`,
    { userUuid },
    (row) => DBs.transformCallback({ row })
  )
}
