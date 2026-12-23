import { ArenaAppInfo, ArenaAppPlatform, ArenaUuid } from '@openforis/arena-core'

import { Logger } from '../../log'
import { lookupCountry } from '../geoIp'
import { UserSession, UserSignIn } from '../../model'
import {
  UserAppUsageRepository,
  UserAppUsageType,
  UserRefreshTokenRepository,
  UserSignInRepository,
} from '../../repository'

const logger = new Logger('UserAccessService')

// longer values are cut (they come from the clients)
const maxValueLength = 64
const maxUserAgentLength = 512

// sign-ins older than this are deleted (they include the IP address, personal data)
export const userSignInRetentionDays = 90
const defaultSignInsLimit = 20

const sanitize = (value: unknown, maxLength: number): string =>
  typeof value === 'string' ? value.trim().slice(0, maxLength) : ''

const sanitizeOrNull = (value: unknown, maxLength: number): string | null => sanitize(value, maxLength) || null

/**
 * Returns the known fields of the app info sent by a client, cut to a safe length; null if no app id is specified.
 */
export const sanitizeAppInfo = (appInfo?: Partial<ArenaAppInfo> | null): ArenaAppInfo | null => {
  const appId = sanitize(appInfo?.appId, maxValueLength)
  if (!appId) return null
  const platform = sanitize(appInfo?.platform, maxValueLength)
  return {
    appId,
    version: sanitize(appInfo?.version, maxValueLength),
    ...(platform ? { platform: platform as ArenaAppPlatform } : {}),
  }
}

/**
 * Records a use of an app by a user (sign-in, session refresh, WebSocket connection), with the country of the IP address.
 * Never throws: an error is only logged, so that it cannot break the sign-in or the connection.
 */
export const recordUserAppUsage = async (params: {
  userUuid: ArenaUuid
  type: UserAppUsageType
  appInfo?: Partial<ArenaAppInfo> | null
  ipAddress?: string | null
  userAgent?: string | null
}): Promise<void> => {
  const { userUuid, type, appInfo, ipAddress, userAgent } = params
  try {
    await UserAppUsageRepository.record({
      userUuid,
      type,
      appId: sanitize(appInfo?.appId, maxValueLength),
      appVersion: sanitize(appInfo?.version, maxValueLength),
      platform: sanitize(appInfo?.platform, maxValueLength),
      country: await lookupCountry(sanitizeOrNull(ipAddress, maxValueLength)),
      userAgent: sanitizeOrNull(userAgent, maxUserAgentLength),
    })
  } catch (error) {
    logger.error(`error recording ${type} app usage of user ${userUuid}: ${error}`)
  }
}

/**
 * Records a sign-in of a user, with the auth provider used (null: email and password).
 * Never throws: an error is only logged, so that it cannot break the sign-in.
 */
export const recordUserSignIn = async (params: {
  userUuid: ArenaUuid
  authProvider?: string | null
  appInfo?: Partial<ArenaAppInfo> | null
  ipAddress?: string | null
  userAgent?: string | null
}): Promise<void> => {
  const { userUuid, authProvider, appInfo, ipAddress, userAgent } = params
  try {
    const ipAddressSanitized = sanitizeOrNull(ipAddress, maxValueLength)
    await UserSignInRepository.insert({
      userUuid,
      authProvider: sanitizeOrNull(authProvider, maxValueLength),
      appInfo: sanitizeAppInfo(appInfo),
      ipAddress: ipAddressSanitized,
      country: await lookupCountry(ipAddressSanitized),
      userAgent: sanitizeOrNull(userAgent, maxUserAgentLength),
    })
  } catch (error) {
    logger.error(`error recording sign-in of user ${userUuid}: ${error}`)
  }
}

/**
 * Fetches the latest sign-ins of a user, the most recent first.
 */
export const fetchUserSignIns = ({
  userUuid,
  limit = defaultSignInsLimit,
}: {
  userUuid: ArenaUuid
  limit?: number
}): Promise<UserSignIn[]> => UserSignInRepository.fetchByUserUuid({ userUuid, limit })

/**
 * Fetches the open sessions of a user (one per valid refresh token), the most recently active first.
 */
export const fetchUserSessions = async ({ userUuid }: { userUuid: ArenaUuid }): Promise<UserSession[]> => {
  const refreshTokens = await UserRefreshTokenRepository.fetchActiveByUserUuid(userUuid)
  return Promise.all(
    refreshTokens.map(async ({ uuid, dateCreated, expiresAt, props }) => {
      const ipAddress = props?.ipAddress || null
      return {
        uuid,
        lastActivityAt: dateCreated,
        expiresAt,
        appInfo: sanitizeAppInfo(props?.appInfo),
        ipAddress,
        country: await lookupCountry(ipAddress),
        userAgent: props?.userAgent || null,
      }
    })
  )
}

/**
 * Deletes the sign-ins older than the retention period; returns the number of deleted ones.
 */
export const deleteOldUserSignIns = (): Promise<number> => UserSignInRepository.deleteOlderThan(userSignInRetentionDays)

export type UserAccessService = {
  fetchUserSignIns: typeof fetchUserSignIns
  fetchUserSessions: typeof fetchUserSessions
  deleteOldUserSignIns: typeof deleteOldUserSignIns
}

export const UserAccessServiceServer: UserAccessService = {
  fetchUserSignIns,
  fetchUserSessions,
  deleteOldUserSignIns,
}

export { UserAppUsageType }
