import jwt from 'jsonwebtoken'
import pgPromise from 'pg-promise'

import {
  ArenaAuthToken,
  ArenaDownloadAuthTokenPayload,
  ArenaUserAuthRefreshToken,
  ArenaUserAuthRefreshTokenPayload,
  ArenaUserAuthRefreshTokenProps,
  ArenaUserAuthTokenPayload,
  ArenaUserAuthTokenService,
  ArenaUserTokenPayload,
  UUIDs,
} from '@openforis/arena-core'

import { DB } from '../../db'

import { Logger } from '../../log'
import { ProcessEnv } from '../../processEnv'
import { UserRefreshTokenRepository } from '../../repository'
import { recordUserAppUsage, UserAppUsageType } from '../userAccess'
import {
  jwtAlgorithm,
  jwtAlgorithms,
  jwtDownloadTokenExpireMs,
  jwtExpiresMs,
  jwtRefreshTokenExpireMs,
  jwtRefreshTokenMobileExpireMs,
  arenaMobileAppId,
} from './userAuthTokenServiceConstants'

const logger = new Logger('UserAuthTokenService')

/**
 * Signs a JWT token with the given payload.
 *
 * @param payload - The payload to sign.
 * @param expiresInSeconds - The expiration time in seconds.
 * @returns The signed JWT token.
 */
const signToken = (payload: ArenaUserTokenPayload, expiresInSeconds: number): string =>
  jwt.sign(payload, ProcessEnv.userAuthTokenSecret, { expiresIn: expiresInSeconds, algorithm: jwtAlgorithm })

/**
 * Refresh tokens (with `uuid`) and download tokens (with `fileName`) are signed with the same secret
 * and also carry `userUuid`: only a payload with neither is an access token.
 */
export const isAccessTokenPayload = (payload: object): boolean => !('uuid' in payload) && !('fileName' in payload)

const createUserAuthTokenPayload = ({ userUuid }: { userUuid: string }): ArenaUserAuthTokenPayload => ({ userUuid })

const createDownloadAuthTokenPayload = ({
  userUuid,
  fileName,
}: {
  userUuid: string
  fileName: string
}): ArenaDownloadAuthTokenPayload => ({
  userUuid,
  fileName,
})

const createAuthTokenFromPayload = (payload: ArenaUserTokenPayload, expiresMs: number): ArenaAuthToken => {
  const now = new Date()
  const expiresAt = new Date(now.getTime() + expiresMs)
  const token = signToken(payload, expiresMs / 1000)
  return { token, dateCreated: now, expiresAt }
}

/**
 * Creates a new user auth token.
 *
 * @param options
 * @param options.userUuid - The UUID of the user for whom the auth token is being created.
 * @returns The created auth token along with its creation and expiration dates.
 */
const createUserAuthToken = ({
  userUuid,
}: {
  userUuid: string
}): { token: string; dateCreated: Date; expiresAt: Date } => {
  const payload: ArenaUserAuthTokenPayload = createUserAuthTokenPayload({ userUuid })
  return createAuthTokenFromPayload(payload, jwtExpiresMs)
}

const getRefreshTokenExpireMs = (props: ArenaUserAuthRefreshTokenProps): number =>
  props?.appInfo?.appId === arenaMobileAppId ? jwtRefreshTokenMobileExpireMs : jwtRefreshTokenExpireMs

const createAndStoreRefreshToken = (
  { userUuid, props }: { userUuid: string; props: ArenaUserAuthRefreshTokenProps },
  client: pgPromise.IBaseProtocol<any> = DB
): Promise<ArenaUserAuthRefreshToken> => {
  const uuid = UUIDs.v4()
  const now = new Date()
  const expireMs = getRefreshTokenExpireMs(props)
  const expiresAt = new Date(now.getTime() + expireMs)
  const payload: ArenaUserAuthRefreshTokenPayload = { ...createUserAuthTokenPayload({ userUuid }), uuid }
  const token = signToken(payload, expireMs / 1000)
  const refreshToken = { uuid, userUuid, token, dateCreated: now, expiresAt, props }
  return UserRefreshTokenRepository.insert(refreshToken, client)
}

// a client that does not send its app info when refreshing the session keeps the one sent when signing in
// (it also gives the refresh token the expiration of that app)
const inheritAppInfo = ({
  props,
  previousProps,
}: {
  props: ArenaUserAuthRefreshTokenProps
  previousProps?: ArenaUserAuthRefreshTokenProps
}): ArenaUserAuthRefreshTokenProps =>
  props?.appInfo || !previousProps?.appInfo ? props : { ...props, appInfo: previousProps.appInfo }

const verifyAndFetchRefreshTokenRecord = async ({
  refreshToken,
  userAuthTokenService,
  t,
}: {
  refreshToken: string
  userAuthTokenService: ArenaUserAuthTokenService
  t: pgPromise.IBaseProtocol<any>
}): Promise<ArenaUserAuthRefreshToken | null> => {
  try {
    const decodedPayload = userAuthTokenService.verifyAuthToken(refreshToken) as ArenaUserAuthRefreshTokenPayload
    const { uuid } = decodedPayload

    const tokenRecord = await UserRefreshTokenRepository.getByUuid(uuid, { includeRevoked: false }, t)

    if (!tokenRecord || tokenRecord.revoked || new Date() > tokenRecord.expiresAt) {
      // If found but revoked/expired, reject. If not found, it's invalid.
      return null
    }
    return tokenRecord
  } catch (error) {
    logger.error(`Error verifying and fetching refresh token record: ${error}`)
    return null
  }
}

export const UserAuthTokenServiceServer: ArenaUserAuthTokenService = {
  async createUserAuthTokens(
    options: { userUuid: string; props: ArenaUserAuthRefreshTokenProps },
    dbClient?: any
  ): Promise<{ authToken: ArenaAuthToken; refreshToken: ArenaUserAuthRefreshToken }> {
    const { userUuid, props } = options
    const authToken = createUserAuthToken({ userUuid })
    const refreshToken = await createAndStoreRefreshToken({ userUuid, props }, dbClient)
    void recordUserAppUsage({
      userUuid,
      type: UserAppUsageType.login,
      appInfo: props?.appInfo,
      ipAddress: props?.ipAddress,
      userAgent: props?.userAgent,
    })
    return { authToken, refreshToken }
  },
  createDownloadAuthToken({ userUuid, fileName }: { userUuid: string; fileName: string }): ArenaAuthToken {
    const payload = createDownloadAuthTokenPayload({ userUuid, fileName })
    return createAuthTokenFromPayload(payload, jwtDownloadTokenExpireMs)
  },
  async getByUuid(tokenUuid: string): Promise<ArenaUserAuthRefreshToken | null> {
    return UserRefreshTokenRepository.getByUuid(tokenUuid)
  },
  async revoke(options: { tokenUuid: string }): Promise<void> {
    const { tokenUuid } = options
    return UserRefreshTokenRepository.revoke(tokenUuid)
  },
  async revokeAll(options: { userUuid: string }): Promise<void> {
    const { userUuid } = options
    return UserRefreshTokenRepository.revokeAll({ userUuid })
  },
  rotateTokens(
    options: {
      refreshToken: string
      refreshTokenProps: ArenaUserAuthRefreshTokenProps
    },
    dbClient: any = DB
  ): Promise<{ authToken: ArenaAuthToken; refreshToken: ArenaUserAuthRefreshToken } | null> {
    const { refreshToken, refreshTokenProps } = options
    if (!refreshToken) {
      return Promise.resolve(null)
    }
    return dbClient
      .tx(async (t: pgPromise.ITask<any>) => {
        const tokenRecord = await verifyAndFetchRefreshTokenRecord({ refreshToken, userAuthTokenService: this, t })
        if (!tokenRecord) {
          return null
        }
        const { uuid, userUuid } = tokenRecord

        const newAuthToken = createUserAuthToken({ userUuid })

        await UserRefreshTokenRepository.revoke(uuid, t)

        const props = inheritAppInfo({ props: refreshTokenProps, previousProps: tokenRecord.props })
        const newRefreshToken = await createAndStoreRefreshToken({ userUuid, props }, t)

        return { authToken: newAuthToken, refreshToken: newRefreshToken }
      })
      .then((result: { authToken: ArenaAuthToken; refreshToken: ArenaUserAuthRefreshToken } | null) => {
        if (result) {
          const { userUuid, props } = result.refreshToken
          void recordUserAppUsage({
            userUuid,
            type: UserAppUsageType.refresh,
            appInfo: props?.appInfo,
            ipAddress: props?.ipAddress,
            userAgent: props?.userAgent,
          })
        }
        return result
      })
  },
  async deleteExpired(): Promise<number> {
    return UserRefreshTokenRepository.deleteExpired()
  },
  verifyAuthToken<P extends ArenaUserTokenPayload>(token: string): P {
    return jwt.verify(token, ProcessEnv.userAuthTokenSecret, { algorithms: jwtAlgorithms }) as P
  },
}

export {
  jwtAlgorithms,
  jwtExpiresMs,
  jwtRefreshTokenExpireMs,
  jwtRefreshTokenMobileExpireMs,
} from './userAuthTokenServiceConstants'
