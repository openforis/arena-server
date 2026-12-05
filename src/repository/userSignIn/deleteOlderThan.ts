import { BaseProtocol, DB, TableUserSignIn } from '../../db'

/**
 * Deletes the sign-ins older than the given number of days; returns the number of deleted rows.
 */
export const deleteOlderThan = async (days: number, client: BaseProtocol = DB): Promise<number> => {
  const table = new TableUserSignIn()
  const result = await client.result(
    `DELETE FROM ${table.nameQualified}
    WHERE ${table.dateCreated.columnName} < (now() AT TIME ZONE 'UTC') - ($/days/ * INTERVAL '1 day')`,
    { days }
  )
  return result.rowCount
}
