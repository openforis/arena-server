import { ArenaAppInfo, ArenaUuid } from '@openforis/arena-core'

import { BaseProtocol, DB, TableUserSignIn } from '../../db'

export type UserSignInInsertParams = {
  userUuid: ArenaUuid
  authProvider?: string | null
  appInfo?: ArenaAppInfo | null
  ipAddress?: string | null
  country?: string | null
  userAgent?: string | null
}

/**
 * Inserts a sign-in of a user.
 */
export const insert = async (params: UserSignInInsertParams, client: BaseProtocol = DB): Promise<void> => {
  const { userUuid, authProvider = null, appInfo = null, ipAddress = null, country = null, userAgent = null } = params
  const table = new TableUserSignIn()
  await client.none(
    `INSERT INTO ${table.nameQualified}
      (${table.userUuid.columnName}, ${table.authProvider.columnName}, ${table.appInfo.columnName},
       ${table.ipAddress.columnName}, ${table.country.columnName}, ${table.userAgent.columnName})
    VALUES ($/userUuid/, $/authProvider/, $/appInfo/::jsonb, $/ipAddress/, $/country/, $/userAgent/)`,
    { userUuid, authProvider, appInfo: appInfo ? JSON.stringify(appInfo) : null, ipAddress, country, userAgent }
  )
}
