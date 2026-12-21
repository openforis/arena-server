import { Express, NextFunction, Request, Response } from 'express'
import passport from 'passport'

import {
  Authorizer,
  Objects,
  ServiceRegistry,
  ServiceType,
  ArenaSurvey,
  ArenaSurveyService,
  ArenaUser,
  ArenaUserAuthTokenService,
  ArenaUserService,
  UserStatus,
  UUIDs,
} from '@openforis/arena-core'

import { Logger } from '../../log'
import { ProcessEnv } from '../../processEnv'
import { createLoginRateLimiters } from '../../server/middleware/loginRateLimit'
import { ExpressInitializer, ServerServiceType } from '../../server'
import { SurveyDataMigrationService, UserTempAuthTokenService, User2FAService } from '../../service'
import { recordUserSignIn } from '../../service/userAccess'
import { Requests } from '../../utils'
import { ApiEndpoint } from '../endpoint'
import { extractRefreshTokenProps, setRefreshTokenCookie } from './authApiCommon'
import { WebSocketEvent, WebSocketServer } from '../../webSocket'

const logger = new Logger('AuthAPI')

// removes the current survey and its prefs (a new user object: the given one is not changed)
export const deletePrefSurvey = (user: ArenaUser): ArenaUser => {
  const surveys = user.prefs?.surveys
  const surveyId = surveys?.current
  if (!surveyId) return user
  const { current: _current, [surveyId]: _surveyPrefs, ...otherSurveys } = surveys
  return { ...user, prefs: { ...user.prefs, surveys: otherSurveys } }
}

const isSurveyDataMigrationPending = async (surveyId: number): Promise<boolean> => {
  const service = ServiceRegistry.getInstance().getService(
    ServerServiceType.surveyDataMigration
  ) as SurveyDataMigrationService
  return service.isPending({ surveyId })
}

// survey of the current survey pref, or null if not found or the user cannot view it
const fetchCurrentSurvey = async (options: { user: ArenaUser; surveyId: number }): Promise<ArenaSurvey | null> => {
  const { user, surveyId } = options
  const surveyService = ServiceRegistry.getInstance().getService(ServiceType.survey) as ArenaSurveyService
  try {
    const survey = await surveyService.get({ surveyId, draft: false, validate: false })
    // the current survey pref can point to any survey: a survey the user cannot view is handled as not found
    if (!Authorizer.canViewSurvey(user, survey)) return null
    return Authorizer.canEditSurvey(user, survey)
      ? await surveyService.get({ surveyId, draft: true, validate: true })
      : survey
  } catch (error: any) {
    logger.error(`error loading survey with id ${surveyId}: ${error.toString()}`)
    return null
  }
}

const sendUserSurvey = async (options: { res: Response; user: ArenaUser; authToken: string }) => {
  const { res, user, authToken } = options
  const surveyId = user.prefs?.surveys?.current
  if (!surveyId) {
    res.json({ user, survey: null, authToken })
    return
  }
  // survey temporarily unavailable: keep the survey pref
  if (await isSurveyDataMigrationPending(surveyId)) {
    res.json({ user, authToken })
    return
  }
  const survey = await fetchCurrentSurvey({ user, surveyId })
  if (survey) {
    res.json({ user, survey, authToken })
    return
  }
  // survey not found or not viewable by the user: remove the survey pref
  const userToUpdate = deletePrefSurvey(user)
  const userService = ServiceRegistry.getInstance().getService(ServiceType.user) as ArenaUserService
  const userUpdated = await userService.updateUserPrefs({ userToUpdate })
  res.json({ user: userUpdated, authToken })
}

export const sendUser = async (options: { res: Response; req: Request; user: ArenaUser; authToken: string }) => {
  const { res, req, user, authToken } = options
  const { includeSurvey } = Requests.getParams(req)
  if (includeSurvey) {
    await sendUserSurvey({ res, user, authToken })
  } else {
    res.json({ user, authToken })
  }
}

/**
 * Creates the access and refresh tokens of a user and sets the refresh token cookie; returns the access token.
 */
export const createSessionTokens = async ({
  req,
  res,
  userUuid,
  authProvider = null,
}: {
  req: Request
  res: Response
  userUuid: string
  // external auth provider id; null: email and password
  authProvider?: string | null
}): Promise<string> => {
  const userAuthTokenService: ArenaUserAuthTokenService = ServiceRegistry.getInstance().getService(
    ServiceType.userAuthToken
  )
  const props = extractRefreshTokenProps({ req })
  const { authToken, refreshToken } = await userAuthTokenService.createUserAuthTokens({ userUuid, props })
  void recordUserSignIn({ userUuid, authProvider, ...props })
  setRefreshTokenCookie({ res, refreshToken })
  return authToken.token
}

const authenticationSuccessful = ({
  req,
  res,
  next,
  user,
  callback,
}: {
  req: Request
  res: Response
  next: NextFunction
  user: ArenaUser
  callback?: () => void
}) =>
  req.logIn(user, { session: false }, async (err) => {
    if (err) {
      next(err)
      callback?.()
    } else {
      try {
        const authToken = await createSessionTokens({ req, res, userUuid: user.uuid })
        await sendUser({ res, req, user, authToken })
      } catch (error) {
        next(error)
      } finally {
        callback?.()
      }
    }
  })

const getUser2FAService = (): User2FAService =>
  ServiceRegistry.getInstance().getService(ServerServiceType.user2FA) as User2FAService

const handle2FARequired = async ({
  req,
  res,
  userUuid,
}: {
  req: Request
  res: Response
  userUuid: string
}): Promise<boolean> => {
  // 2FA is enabled - require verification
  const { twoFactorToken } = Requests.getParams(req)

  if (!twoFactorToken) {
    // No 2FA token provided - send response indicating 2FA is required
    res.status(200).json({
      twoFactorRequired: true,
      userUuid,
      message: '2FA verification required',
    })
    return false
  }
  // Verify 2FA token against all enabled devices
  const user2FAService = getUser2FAService()
  const isValid = await user2FAService.verifyLogin({ userUuid, token: twoFactorToken })
  if (!isValid) {
    res.status(401).json({ message: 'Invalid 2FA code' })
    return false
  }
  return true
}

export const AuthLogin: ExpressInitializer = {
  init: (express: Express): void => {
    const loginRateLimiters = ProcessEnv.loginRateLimitEnabled ? createLoginRateLimiters() : []
    express.post(ApiEndpoint.auth.login(), ...loginRateLimiters, (req: Request, res: Response, next) => {
      passport.authenticate('local', { session: false }, async (err: any, user: ArenaUser, info: any) => {
        if (err) {
          return next(err)
        }
        if (user) {
          // Check if user has any enabled 2FA devices
          const userUuid = user.uuid
          try {
            const user2FAService = getUser2FAService()
            const hasEnabled = await user2FAService.hasEnabledDevices({ userUuid })
            if (hasEnabled) {
              const twoFactorPassed = await handle2FARequired({ req, res, userUuid })
              if (!twoFactorPassed) {
                return
              }
            }
            // Either 2FA is not enabled or verification was successful
            return authenticationSuccessful({ req, res, next, user })
          } catch (error) {
            return next(error)
          }
        }
        return res.status(401).json(info)
      })(req, res, next)
    })
    express.post(ApiEndpoint.auth.loginTemp(), async (req, res: Response, next) => {
      try {
        const { token } = Requests.getParams(req)
        if (Objects.isEmpty(token) || !UUIDs.isUuid(token)) {
          res.status(400).json({ message: 'Temporary auth token is missing or invalid' })
          return
        }
        const serviceRegistry = ServiceRegistry.getInstance()
        const userTempAuthTokenService: UserTempAuthTokenService = serviceRegistry.getService(
          ServerServiceType.userTempAuthToken
        )
        const tempAuthTokenFound = await userTempAuthTokenService.revoke(token)
        if (!tempAuthTokenFound) {
          res.status(401).json({ message: 'Invalid or expired temporary auth token' })
          return
        }
        const { userUuid } = tempAuthTokenFound
        const userService = serviceRegistry.getService(ServiceType.user) as ArenaUserService
        const user = await userService.get({ userUuid })
        if (!user || user.status !== UserStatus.ACCEPTED) {
          res.status(401).json({ message: 'User not found or not accepted for the provided temporary auth token' })
          return
        }

        authenticationSuccessful({
          req,
          res,
          next,
          user,
          callback: () => {
            // notify via WebSocket that temp login was successful
            WebSocketServer.notifyUser(userUuid, WebSocketEvent.tempLoginSuccessful, { token, userUuid })
          },
        })
      } catch (error) {
        next(error)
      }
    })
  },
}
