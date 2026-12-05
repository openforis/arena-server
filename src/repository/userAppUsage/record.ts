import { BaseProtocol, DB, TableUserAppUsage } from '../../db'

export enum UserAppUsageType {
  // sign-in (password, temporary token or external provider)
  login = 'login',
  // session refreshed (the web app and Arena Mobile do it at most once an hour while in use)
  refresh = 'refresh',
  // WebSocket connection (a page of the web app opened)
  connection = 'connection',
}

export type UserAppUsageRecordParams = {
  userUuid: string
  type: UserAppUsageType
  appId: string
  appVersion: string
  platform: string
  userAgent?: string | null
}

const countColumnByType = (table: TableUserAppUsage): Record<UserAppUsageType, string> => ({
  [UserAppUsageType.login]: table.loginsCount.columnName,
  [UserAppUsageType.refresh]: table.refreshesCount.columnName,
  [UserAppUsageType.connection]: table.connectionsCount.columnName,
})

/**
 * Records a use of an app by a user in the row of the current day (UTC) and app: increments the count of the type
 * and updates the last seen time and the user agent.
 */
export const record = async (params: UserAppUsageRecordParams, client: BaseProtocol = DB): Promise<void> => {
  const { userUuid, type, appId, appVersion, platform, userAgent = null } = params
  const table = new TableUserAppUsage()
  const countColumn = countColumnByType(table)[type]

  await client.none(
    `
    INSERT INTO ${table.nameQualified}
      (${table.userUuid.columnName}, ${table.date.columnName}, ${table.appId.columnName}, ${table.appVersion.columnName},
       ${table.platform.columnName}, ${countColumn}, ${table.userAgent.columnName})
    VALUES
      ($/userUuid/, (now() AT TIME ZONE 'UTC')::date, $/appId/, $/appVersion/, $/platform/, 1, $/userAgent/)
    ON CONFLICT ON CONSTRAINT user_app_usage_pkey
    DO UPDATE SET
      ${countColumn} = ${table.nameQualified}.${countColumn} + 1,
      ${table.lastSeenAt.columnName} = (now() AT TIME ZONE 'UTC'),
      ${table.userAgent.columnName} = COALESCE(EXCLUDED.${table.userAgent.columnName}, ${table.nameQualified}.${table.userAgent.columnName})
    `,
    { userUuid, appId, appVersion, platform, userAgent }
  )
}
