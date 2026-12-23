import { BaseProtocol, DB, DBs, SqlUpdateBuilder, TableUser2FADevice } from '../../db'
import { User2FADevice } from '../../model'
import type { ArenaUuid } from '@openforis/arena-core'

type User2FADeviceUpdate = Partial<User2FADevice> & { uuid: ArenaUuid }

const buildUpdateQuery = (
  options: User2FADeviceUpdate,
  userUuid?: ArenaUuid
): { sql: string; values: Record<string, any> } => {
  const { uuid, deviceName, secret, enabled, backupCodes } = options

  const table = new TableUser2FADevice()

  const valuesByColumn: Record<string, any> = {}

  if (deviceName !== undefined) {
    valuesByColumn[table.deviceName.columnName] = deviceName
  }
  if (secret !== undefined) {
    valuesByColumn[table.secret.columnName] = secret
  }
  if (enabled !== undefined) {
    valuesByColumn[table.enabled.columnName] = enabled
  }
  if (backupCodes !== undefined) {
    valuesByColumn[table.backupCodes.columnName] = JSON.stringify(backupCodes)
  }
  // Always update dateModified
  valuesByColumn[table.dateModified.columnName] = new Date()

  const conditions = [`${table.uuid} = $/uuid/`]
  if (userUuid !== undefined) {
    conditions.push(`${table.userUuid} = $/userUuid/`)
  }

  const sql = new SqlUpdateBuilder()
    .update(table)
    .setColumnNames(Object.keys(valuesByColumn))
    .where(...conditions)
    .returning(...table.columns)
    .build()

  return { sql, values: { ...valuesByColumn, uuid, userUuid } }
}

/**
 * Updates a 2FA device.
 *
 * @param options - The 2FA device data to update
 * @param client - Database client
 */
export const update = (options: User2FADeviceUpdate, client: BaseProtocol = DB): Promise<User2FADevice> => {
  const { sql, values } = buildUpdateQuery(options)
  return client.one<User2FADevice>(sql, values, (row) => DBs.transformCallback({ row }))
}

/**
 * Updates a 2FA device of the specified user.
 *
 * @returns The updated device, or null if the user has no device with the specified uuid.
 */
export const updateUserDevice = (
  options: User2FADeviceUpdate & { userUuid: ArenaUuid },
  client: BaseProtocol = DB
): Promise<User2FADevice | null> => {
  const { userUuid, ...deviceUpdate } = options
  const { sql, values } = buildUpdateQuery(deviceUpdate, userUuid)
  return client.oneOrNone<User2FADevice>(sql, values, (row) => DBs.transformCallback({ row }))
}
