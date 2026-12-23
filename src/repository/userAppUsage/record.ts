import { BaseProtocol, DB, TableUserAppUsage } from '../../db'
import type { ArenaUuid } from '@openforis/arena-core'

export enum UserAppUsageType {
  // sign-in (password, temporary token or external provider)
  login = 'login',
  // session refreshed (the web app and Arena Mobile do it at most once an hour while in use)
  refresh = 'refresh',
  // WebSocket connection (a page of the web app opened)
  connection = 'connection',
}

export type UserAppUsageRecordParams = {
  userUuid: ArenaUuid
  type: UserAppUsageType
  appId: string
  appVersion: string
  platform: string
  // ISO 3166-1 alpha-2 code of the country of the IP address
  country?: string | null
  userAgent?: string | null
}

const countColumnByType = (table: TableUserAppUsage): Record<UserAppUsageType, string> => ({
  [UserAppUsageType.login]: table.loginsCount.columnName,
  [UserAppUsageType.refresh]: table.refreshesCount.columnName,
  [UserAppUsageType.connection]: table.connectionsCount.columnName,
})

/**
 * Records a use of an app by a user in the row of the current day (UTC) and app: increments the count of the type
 * and updates the last seen time, the country and the user agent (when known).
 */
export const record = async (params: UserAppUsageRecordParams, client: BaseProtocol = DB): Promise<void> => {
  const { userUuid, type, appId, appVersion, platform, country = null, userAgent = null } = params
  const table = new TableUserAppUsage()
  const countColumn = countColumnByType(table)[type]

  await client.none(
    `
    INSERT INTO ${table.nameQualified}
      (${table.userUuid.columnName}, ${table.date.columnName}, ${table.appId.columnName}, ${table.appVersion.columnName},
       ${table.platform.columnName}, ${countColumn}, ${table.country.columnName}, ${table.userAgent.columnName})
    VALUES
      ($/userUuid/, (now() AT TIME ZONE 'UTC')::date, $/appId/, $/appVersion/, $/platform/, 1, $/country/, $/userAgent/)
    ON CONFLICT ON CONSTRAINT user_app_usage_pkey
    DO UPDATE SET
      ${countColumn} = ${table.nameQualified}.${countColumn} + 1,
      ${table.lastSeenAt.columnName} = (now() AT TIME ZONE 'UTC'),
      ${table.country.columnName} = COALESCE(EXCLUDED.${table.country.columnName}, ${table.nameQualified}.${table.country.columnName}),
      ${table.userAgent.columnName} = COALESCE(EXCLUDED.${table.userAgent.columnName}, ${table.nameQualified}.${table.userAgent.columnName})
    `,
    { userUuid, appId, appVersion, platform, country, userAgent }
  )
}
