import { ArenaAppInfo } from '@openforis/arena-core'

import { Logger } from '../../log'
import { UserActivityRepository, UserActivityType } from '../../repository/userActivity'

const logger = new Logger('UserActivityService')

// longer values are cut (they come from the clients)
const maxValueLength = 64
const maxUserAgentLength = 512

const sanitize = (value: unknown, maxLength: number): string =>
  typeof value === 'string' ? value.trim().slice(0, maxLength) : ''

/**
 * Records an activity of a user (sign-in, session refresh, WebSocket connection) with the app the user is using.
 * Never throws: an error is only logged, so that it cannot break the sign-in or the connection.
 */
export const recordUserActivity = async (params: {
  userUuid: string
  type: UserActivityType
  appInfo?: Partial<ArenaAppInfo> | null
  userAgent?: string | null
}): Promise<void> => {
  const { userUuid, type, appInfo, userAgent } = params
  try {
    await UserActivityRepository.record({
      userUuid,
      type,
      appId: sanitize(appInfo?.appId, maxValueLength),
      appVersion: sanitize(appInfo?.version, maxValueLength),
      platform: sanitize(appInfo?.platform, maxValueLength),
      userAgent: sanitize(userAgent, maxUserAgentLength) || null,
    })
  } catch (error) {
    logger.error(`error recording ${type} activity of user ${userUuid}: ${error}`)
  }
}

export { UserActivityType }
