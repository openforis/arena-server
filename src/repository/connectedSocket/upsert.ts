import { ArenaAppInfo, ArenaUuid } from '@openforis/arena-core'

import { BaseProtocol, DB, TableConnectedSocket } from '../../db'

/**
 * Inserts a connected_socket row, or refreshes it if the socket ID already exists.
 *
 * @param params - Socket ID, owning user UUID and app of the client
 * @param client - Database client
 */
export const upsert = async (
  params: { socketId: string; userUuid: ArenaUuid; appInfo?: ArenaAppInfo | null },
  client: BaseProtocol = DB
): Promise<void> => {
  const { socketId, userUuid, appInfo = null } = params
  const table = new TableConnectedSocket()

  const sql = `
    INSERT INTO ${table.nameQualified}
      (${table.socketId.columnName}, ${table.userUuid.columnName}, ${table.appInfo.columnName})
    VALUES
      ($1, $2, $3::jsonb)
    ON CONFLICT (${table.socketId.columnName})
    DO UPDATE SET
      ${table.userUuid.columnName} = EXCLUDED.${table.userUuid.columnName},
      ${table.appInfo.columnName} = EXCLUDED.${table.appInfo.columnName},
      ${table.lastSeenAt.columnName} = (now() AT TIME ZONE 'UTC')
  `
  await client.none(sql, [socketId, userUuid, appInfo ? JSON.stringify(appInfo) : null])
}
