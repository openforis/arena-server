import { BaseProtocol, DB, SqlDeleteBuilder, TableUser2FADevice } from '../../db'
import type { ArenaUuid } from '@openforis/arena-core'

const deleteWhereCondition = (values: Record<string, any>, client: BaseProtocol = DB): Promise<number> => {
  const table = new TableUser2FADevice()
  const sql = new SqlDeleteBuilder().deleteFrom(table).where(values).build()
  return client.result(sql, values, (result) => result.rowCount)
}

/**
 * Deletes a 2FA device by its UUID.
 *
 * @param deviceUuid - The device UUID
 * @param userUuid - The user UUID (to ensure the device belongs to the user)
 * @param client - Database client
 * @returns The number of deleted devices (0 or 1).
 */
export const deleteByDeviceUuid = async (
  {
    deviceUuid,
    userUuid,
  }: {
    deviceUuid: ArenaUuid
    userUuid: ArenaUuid
  },
  client: BaseProtocol = DB
): Promise<number> => {
  const table = new TableUser2FADevice()
  const values = { [table.uuid.columnName]: deviceUuid, [table.userUuid.columnName]: userUuid }
  return deleteWhereCondition(values, client)
}

/**
 * Deletes all 2FA devices for a user.
 *
 * @param userUuid - The user UUID
 * @param client - Database client
 */
export const deleteByUserUuid = async (userUuid: ArenaUuid, client: BaseProtocol = DB): Promise<void> => {
  const table = new TableUser2FADevice()
  const values = { [table.userUuid.columnName]: userUuid }
  await deleteWhereCondition(values, client)
}
