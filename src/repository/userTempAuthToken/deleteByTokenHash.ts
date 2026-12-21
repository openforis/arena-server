import { BaseProtocol, DB, DBs, SqlDeleteBuilder, TableUserTempAuthToken } from '../../db'
import { UserTempAuthTokenStored } from '../../model'

/**
 * Deletes a temporary auth token by its hash, if it is not expired.
 *
 * @param tokenHash - Hash of the token to delete
 * @param client - Database client
 * @return The deleted UserTempAuthTokenStored or null if not found or expired
 */
export const deleteByTokenHash = (
  tokenHash: string,
  client: BaseProtocol = DB
): Promise<UserTempAuthTokenStored | null> => {
  const table = new TableUserTempAuthToken()

  const sql = new SqlDeleteBuilder()
    .deleteFrom(table)
    .whereRaw(`${table.tokenHash} = $/tokenHash/ AND ${table.dateExpiresAt} > NOW()`)
    .returning(...table.columns)
    .build()

  return client.oneOrNone(sql, { tokenHash }, (row) => DBs.transformCallback({ row }))
}
