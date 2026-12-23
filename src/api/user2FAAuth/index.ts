import { Express, NextFunction, Request, Response } from 'express'

import { ServiceRegistry, ArenaUser, ArenaUuid } from '@openforis/arena-core'

import { ProcessEnv } from '../../processEnv'
import type { ExpressInitializer } from '../../server/expressInitializer'
import { createLoginRateLimiters } from '../../server/middleware/loginRateLimit'
import { User2FAService, User2FAServiceErrorMessageKeys, ServerServiceType } from '../../service'
import { Requests } from '../../utils'
import { ApiEndpoint } from '../endpoint'

const getUser2FAService = (): User2FAService =>
  ServiceRegistry.getInstance().getService(ServerServiceType.user2FA) as User2FAService

const checkDeviceUuid = (deviceUuid: ArenaUuid | undefined, res: Response): boolean => {
  if (!deviceUuid) {
    res.status(400).json({ message: 'Device UUID is required' })
    return false
  }
  return true
}

/**
 * When the user has enabled devices, removing them requires a valid 2FA code (TOTP or backup code).
 * Sends the error response and returns false if the code is missing or not valid.
 */
const checkTwoFactorToken = async (req: Request, res: Response, userUuid: ArenaUuid): Promise<boolean> => {
  const service = getUser2FAService()
  const enabledDevices = await service.getEnabledDevices({ userUuid })
  if (enabledDevices.length === 0) return true
  const { twoFactorToken } = Requests.getParams(req)
  if (
    typeof twoFactorToken === 'string' &&
    (await service.verifyLogin({ userUuid, token: twoFactorToken, enabledDevices }))
  ) {
    return true
  }
  res.status(401).json({ message: User2FAServiceErrorMessageKeys.invalidVerificationCode })
  return false
}

export const User2FAAuthApi: ExpressInitializer = {
  init: (express: Express): void => {
    // failed 2FA code checks are limited like failed logins
    const twoFactorRateLimiters = ProcessEnv.loginRateLimitEnabled ? createLoginRateLimiters() : []

    // GET /api/2fa/devices - Get all 2FA devices for the current user
    express.get(ApiEndpoint.user2FAAuth.devices(), async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user: ArenaUser = Requests.getUser(req)
        const service = getUser2FAService()
        const list = await service.getDevices({ userUuid: user.uuid })
        return res.json({ list })
      } catch (error) {
        return next(error)
      }
    })

    // GET /api/2fa/devices/count - Get count of 2FA devices for the current user
    express.get(ApiEndpoint.user2FAAuth.devicesCount(), async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user: ArenaUser = Requests.getUser(req)
        const service = getUser2FAService()
        const count = await service.countDevices({ userUuid: user.uuid })
        return res.json({ count })
      } catch (error) {
        return next(error)
      }
    })

    // GET /api/2fa/device/:deviceUuid - Get a specific 2FA device by its UUID
    express.get(ApiEndpoint.user2FAAuth.device(), async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user: ArenaUser = Requests.getUser(req)
        const { deviceUuid } = Requests.getParams(req)

        if (!checkDeviceUuid(deviceUuid, res)) return

        const service = getUser2FAService()
        const device = await service.getDevice({ deviceUuid, userUuid: user.uuid })

        return res.json(device)
      } catch (error) {
        return next(error)
      }
    })

    // POST /api/2fa/device/add - Add a new 2FA device
    express.post(ApiEndpoint.user2FAAuth.addDevice(), async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user: ArenaUser = Requests.getUser(req)
        const { deviceName } = Requests.getParams(req)

        if (!deviceName) {
          return res.status(400).json({ message: 'Device name is required' })
        }

        const { uuid: userUuid, email: userEmail } = user

        const service = getUser2FAService()
        const device = await service.addDevice({ userUuid, userEmail, deviceName })

        return res.json(device)
      } catch (error) {
        return next(error)
      }
    })

    // POST /api/2fa/device/:deviceUuid/verify - Verify and enable a 2FA device
    express.post(ApiEndpoint.user2FAAuth.verifyDevice(), async (req: Request, res: Response, next: NextFunction) => {
      try {
        const user: ArenaUser = Requests.getUser(req)
        const { deviceUuid, token1, token2 } = Requests.getParams(req)

        if (!deviceUuid || !token1 || !token2) {
          return res.status(400).json({ message: 'Device UUID and tokens are required' })
        }

        const service = getUser2FAService()
        const device = await service.verifyDevice({ deviceUuid, userUuid: user.uuid, token1, token2 })

        return res.json(device)
      } catch (error) {
        return next(error)
      }
    })

    // DELETE /api/2fa/device/:deviceUuid/remove - Remove a 2FA device
    express.delete(
      ApiEndpoint.user2FAAuth.removeDevice(),
      ...twoFactorRateLimiters,
      async (req: Request, res: Response, next: NextFunction) => {
        try {
          const user: ArenaUser = Requests.getUser(req)
          const { deviceUuid } = Requests.getParams(req)

          if (!checkDeviceUuid(deviceUuid, res)) return
          if (!(await checkTwoFactorToken(req, res, user.uuid))) return

          const service = getUser2FAService()
          await service.removeDevice({ deviceUuid, userUuid: user.uuid })
          return res.json({ success: true })
        } catch (error) {
          return next(error)
        }
      }
    )

    // POST /api/2fa/devices/disable-all - Disable all 2FA devices
    express.post(
      ApiEndpoint.user2FAAuth.disableAll(),
      ...twoFactorRateLimiters,
      async (req: Request, res: Response, next: NextFunction) => {
        try {
          const user: ArenaUser = Requests.getUser(req)
          if (!(await checkTwoFactorToken(req, res, user.uuid))) return
          const service = getUser2FAService()
          await service.disableAll({ userUuid: user.uuid })
          return res.json({ success: true })
        } catch (error) {
          return next(error)
        }
      }
    )

    // POST /api/2fa/device/:deviceUuid/regenerate-backup-codes - Regenerate backup codes for a device
    express.post(
      ApiEndpoint.user2FAAuth.regenerateBackupCodes(),
      async (req: Request, res: Response, next: NextFunction) => {
        try {
          const user: ArenaUser = Requests.getUser(req)
          const { deviceUuid } = Requests.getParams(req)

          if (!checkDeviceUuid(deviceUuid, res)) return

          const service = getUser2FAService()
          const backupCodes = await service.regenerateBackupCodes({ deviceUuid, userUuid: user.uuid })
          return res.json({ backupCodes })
        } catch (error) {
          return next(error)
        }
      }
    )
  },
}
