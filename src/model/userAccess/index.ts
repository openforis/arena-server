import { ArenaAppInfo, ArenaUuid } from '@openforis/arena-core'

/** Sign-in to a user account. */
export type UserSignIn = {
  id: string
  dateCreated: Date
  // external auth provider id; null: email and password
  authProvider: string | null
  appInfo: ArenaAppInfo | null
  ipAddress: string | null
  // ISO 3166-1 alpha-2 code of the country of the IP address
  country: string | null
  userAgent: string | null
}

/** Open session of a user (valid refresh token). */
export type UserSession = {
  uuid: ArenaUuid
  // time of the sign-in or of the last session refresh
  lastActivityAt: Date
  expiresAt: Date
  appInfo: ArenaAppInfo | null
  ipAddress: string | null
  // ISO 3166-1 alpha-2 code of the country of the IP address
  country: string | null
  userAgent: string | null
}
