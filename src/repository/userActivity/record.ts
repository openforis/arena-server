import { BaseProtocol, DB, TableUserActivity } from '../../db'

export enum UserActivityType {
  // sign-in (password, temporary token or external provider)
  login = 'login',
  // session refreshed (the web app and Arena Mobile do it at most once an hour while in use)
  refresh = 'refresh',
  // WebSocket connection (a page of the web app opened)
  connection = 'connection',
}

export type UserActivityRecordParams = {
  userUuid: string
  type: UserActivityType
  appId: string
  appVersion: string
  platform: string
  userAgent?: string | null
}

const countColumnByType = (table: TableUserActivity): Record<UserActivityType, string> => ({
  [UserActivityType.login]: table.loginsCount.columnName,
  [UserActivityType.refresh]: table.refreshesCount.columnName,
  [UserActivityType.connection]: table.connectionsCount.columnName,
})

/**
 * Records an activity of a user in the row of the current day (UTC) and app: increments the count of the activity type
 * and updates the last seen time and the user agent.
 */
export const record = async (params: UserActivityRecordParams, client: BaseProtocol = DB): Promise<void> => {
  const { userUuid, type, appId, appVersion, platform, userAgent = null } = params
  const table = new TableUserActivity()
  const countColumn = countColumnByType(table)[type]

  await client.none(
    `
    INSERT INTO ${table.nameQualified}
      (${table.userUuid.columnName}, ${table.date.columnName}, ${table.appId.columnName}, ${table.appVersion.columnName},
       ${table.platform.columnName}, ${countColumn}, ${table.userAgent.columnName})
    VALUES
      ($/userUuid/, (now() AT TIME ZONE 'UTC')::date, $/appId/, $/appVersion/, $/platform/, 1, $/userAgent/)
    ON CONFLICT ON CONSTRAINT user_activity_pkey
    DO UPDATE SET
      ${countColumn} = ${table.nameQualified}.${countColumn} + 1,
      ${table.lastSeenAt.columnName} = (now() AT TIME ZONE 'UTC'),
      ${table.userAgent.columnName} = COALESCE(EXCLUDED.${table.userAgent.columnName}, ${table.nameQualified}.${table.userAgent.columnName})
    `,
    { userUuid, appId, appVersion, platform, userAgent }
  )
}
