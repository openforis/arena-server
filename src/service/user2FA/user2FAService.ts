import { generateSecret as generateOtpSecret, generateURI, verifySync } from 'otplib'
import * as crypto from 'node:crypto'
import bcrypt from 'bcryptjs'

import {
  ArenaServerConstants,
  User2FADevice,
  User2FADeviceForClient,
  User2FADeviceForClientFirstTimeSetup,
} from '../../model'
import { User2FADeviceRepository } from '../../repository'
import { BaseProtocol, DB } from '../../db'
import { ProcessEnv } from '../../processEnv'
import { ServerError, ServerErrorCode } from '../../utils'
import type { ArenaUuid } from '@openforis/arena-core'

const ENCRYPTION_VERSION = 'v1'
const backupCodeHashRounds = 10

export const User2FAServiceErrorMessageKeys = {
  deviceNotFound: 'appErrors.user2FA.deviceNotFound',
  invalidVerificationCode: 'appErrors.user2FA.invalidVerificationCode',
}

let secretKeyCache: { secret: string; key: Buffer } | null = null

// cached: the key changes only with the secret
const getSecretKey = (): Buffer => {
  const secret = ProcessEnv.user2FASecret
  if (secretKeyCache?.secret !== secret) {
    secretKeyCache = { secret, key: crypto.createHash('sha256').update(secret).digest() }
  }
  return secretKeyCache.key
}

const encryptSecret = (secret: string): string => {
  const iv = crypto.randomBytes(12)
  const key = getSecretKey()
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [ENCRYPTION_VERSION, iv.toString('base64'), tag.toString('base64'), ciphertext.toString('base64')].join('.')
}

const decryptSecret = (secret: string): string => {
  if (!secret.startsWith(`${ENCRYPTION_VERSION}.`)) {
    return secret
  }

  const [version, ivBase64, tagBase64, ciphertextBase64] = secret.split('.')
  if (version !== ENCRYPTION_VERSION || !ivBase64 || !tagBase64 || !ciphertextBase64) {
    throw new Error('Invalid encrypted 2FA secret')
  }

  const key = getSecretKey()
  const iv = Buffer.from(ivBase64, 'base64')
  const tag = Buffer.from(tagBase64, 'base64')
  const ciphertext = Buffer.from(ciphertextBase64, 'base64')

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv)
  decipher.setAuthTag(tag)

  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
}

const isBcryptHash = (value: string): boolean => value.startsWith('$2')

// TOTP codes are 6 digits; backup codes are 32 hex characters with dashes, so a token is never both
const totpTokenRegExp = /^\d{6}$/
const backupCodeRegExp = /^[0-9A-F]{4}(-[0-9A-F]{4}){7}$/

// async: bcrypt is slow on purpose, the sync version would block the event loop
const hashBackupCodes = (codes: string[]): Promise<string[]> =>
  Promise.all(codes.map((code) => bcrypt.hash(code, backupCodeHashRounds)))

const formatBackupCode = (code: string): string => {
  const chunks = code.match(/.{1,4}/g)
  return chunks ? chunks.join('-') : code
}

// backup codes are accepted in any letter case, with or without dashes
const normalizeBackupCode = (token: string): string => formatBackupCode(token.replaceAll(/[\s-]/g, '').toUpperCase())

const normalizeBackupCodesAfterPlainMatch = async (codes: string[], usedToken: string): Promise<string[]> => {
  const remainingPlain = codes.filter((code) => !isBcryptHash(code) && code !== usedToken)
  const remainingHashed = codes.filter((code) => isBcryptHash(code))
  return [...remainingHashed, ...(await hashBackupCodes(remainingPlain))]
}

const findAndConsumeBackupCode = async (
  codes: string[] | undefined,
  token: string
): Promise<{ matched: boolean; updatedCodes?: string[] }> => {
  if (!codes || codes.length === 0 || !backupCodeRegExp.test(token)) {
    return { matched: false }
  }

  for (const code of codes) {
    if (isBcryptHash(code)) {
      if (await bcrypt.compare(token, code)) {
        return { matched: true, updatedCodes: codes.filter((entry) => entry !== code) }
      }
      continue
    }

    if (code === token) {
      return { matched: true, updatedCodes: await normalizeBackupCodesAfterPlainMatch(codes, token) }
    }
  }

  return { matched: false }
}

/**
 * Generates a new 2FA secret and QR code URL for a device.
 */
const generateSecret = (options: { userEmail: string; deviceName: string }): { secret: string; otpAuthUrl: string } => {
  const { userEmail, deviceName } = options

  const secret = generateOtpSecret()
  const accountName = `${deviceName} - ${userEmail}`
  const otpAuthUrl = generateURI({
    issuer: ArenaServerConstants.appId,
    label: accountName,
    secret,
  })

  return { secret, otpAuthUrl }
}

/**
 * Generates backup codes for 2FA recovery.
 */
const generateBackupCodes = (): string[] => {
  const codes: string[] = []
  for (let i = 0; i < 8; i++) {
    const rawCode = crypto.randomBytes(16).toString('hex').toUpperCase()
    codes.push(formatBackupCode(rawCode))
  }
  return codes
}

/**
 * Verifies a TOTP token against a secret.
 */
const verifyTokenTimeStep = (options: { secret: string; token: string; afterTimeStep?: number }): number | null => {
  const { secret, token, afterTimeStep } = options
  // otplib throws on malformed tokens (e.g. a backup code that did not match): treat them as invalid
  if (!totpTokenRegExp.test(token)) return null
  const result = verifySync({
    secret,
    token,
    // Allow for clock skew: 2 TOTP windows on either side of current time.
    epochTolerance: 60,
    // Reject codes at or before the last accepted one (replay)
    afterTimeStep,
  })
  // timeStep is only in TOTP results (verifySync's result type also covers HOTP)
  return result.valid && 'timeStep' in result ? result.timeStep : null
}

const verifyToken = (options: { secret: string; token: string }): boolean => verifyTokenTimeStep(options) !== null

const to2FADeviceForClient = (device: User2FADevice): User2FADeviceForClient => {
  const { uuid, userUuid, deviceName, enabled, dateCreated, dateModified } = device
  return { uuid, userUuid, deviceName, enabled, dateCreated, dateModified }
}

/**
 * Initiates 2FA setup for a new device (generates secret and QR code but doesn't enable it yet).
 */
const addDevice = async (options: {
  userUuid: ArenaUuid
  userEmail: string
  deviceName: string
  client?: BaseProtocol
}): Promise<User2FADeviceForClientFirstTimeSetup> => {
  const { userUuid, userEmail, deviceName, client = DB } = options

  const { secret, otpAuthUrl } = generateSecret({ userEmail, deviceName })
  const backupCodes = generateBackupCodes()
  const backupCodesHashed = await hashBackupCodes(backupCodes)
  const encryptedSecret = encryptSecret(secret)

  const enabled = false
  const device = await User2FADeviceRepository.insert(
    {
      userUuid,
      deviceName,
      secret: encryptedSecret,
      enabled,
      backupCodes: backupCodesHashed,
    },
    client
  )
  return {
    ...to2FADeviceForClient(device),
    backupCodes, // Return plain backup codes only at setup time
    otpAuthUrl, // Return OTP auth URL only at setup time (for QR code generation)
    secret, // Return plain secret only at setup time (for users who want to enter it manually instead of using QR code)
  }
}

const getDeviceSafe = async (
  options: {
    deviceUuid: ArenaUuid
    userUuid: ArenaUuid
  },
  client: BaseProtocol
): Promise<User2FADevice> => {
  const { deviceUuid, userUuid } = options
  const device = await User2FADeviceRepository.getByDeviceUuid({ deviceUuid, userUuid }, client)

  if (!device) {
    throw new ServerError(User2FAServiceErrorMessageKeys.deviceNotFound, undefined, ServerErrorCode.NOT_FOUND)
  }
  return device
}

const updateUserDeviceSafe = async (
  options: Partial<User2FADevice> & { uuid: ArenaUuid; userUuid: ArenaUuid },
  client: BaseProtocol
): Promise<User2FADevice> => {
  const device = await User2FADeviceRepository.updateUserDevice(options, client)
  if (!device) {
    throw new ServerError(User2FAServiceErrorMessageKeys.deviceNotFound, undefined, ServerErrorCode.NOT_FOUND)
  }
  return device
}

/**
 * Gets a specific 2FA device by its UUID.
 */
const getDevice = async (
  options: {
    deviceUuid: ArenaUuid
    userUuid: ArenaUuid
  },
  client: BaseProtocol = DB
): Promise<User2FADeviceForClient> => {
  const { deviceUuid, userUuid } = options
  const device = await getDeviceSafe({ deviceUuid, userUuid }, client)
  return to2FADeviceForClient(device)
}

/**
 * Verifies and enables a 2FA device.
 */
const verifyDevice = async (
  options: {
    deviceUuid: ArenaUuid
    userUuid: ArenaUuid
    token1: string
    token2: string
  },
  client: BaseProtocol = DB
): Promise<User2FADeviceForClient> => {
  const { deviceUuid, userUuid, token1, token2 } = options

  const device = await getDeviceSafe({ deviceUuid, userUuid }, client)
  const secret = decryptSecret(device.secret)

  // Verify the provided tokens against the secret
  const isValid = token1 !== token2 && [token1, token2].every((token) => verifyToken({ secret, token }))
  if (!isValid) {
    throw new ServerError(
      User2FAServiceErrorMessageKeys.invalidVerificationCode,
      undefined,
      ServerErrorCode.BAD_REQUEST
    )
  }
  // Enable the device
  const enabled = true
  const updated = await User2FADeviceRepository.update({ uuid: deviceUuid, enabled }, client)
  return to2FADeviceForClient(updated)
}

/**
 * Removes a 2FA device.
 */
const removeDevice = async (
  options: {
    deviceUuid: ArenaUuid
    userUuid: ArenaUuid
  },
  client: BaseProtocol = DB
): Promise<void> => {
  const { deviceUuid, userUuid } = options
  const deletedCount = await User2FADeviceRepository.deleteByDeviceUuid({ deviceUuid, userUuid }, client)
  if (deletedCount === 0) {
    throw new ServerError(User2FAServiceErrorMessageKeys.deviceNotFound, undefined, ServerErrorCode.NOT_FOUND)
  }
}

/**
 * Disables all 2FA devices for a user.
 */
const disableAll = async (options: { userUuid: ArenaUuid; client?: BaseProtocol }): Promise<void> => {
  const { userUuid, client = DB } = options

  await User2FADeviceRepository.deleteByUserUuid(userUuid, client)
}

/**
 * Counts the number of 2FA devices for a user.
 */
const countDevices = async (options: { userUuid: ArenaUuid; client?: BaseProtocol }): Promise<number> => {
  const { userUuid, client = DB } = options

  return User2FADeviceRepository.countByUserUuid(userUuid, client)
}

/**
 * Gets all 2FA devices for a user.
 */
const getDevices = async (options: {
  userUuid: ArenaUuid
  client?: BaseProtocol
}): Promise<User2FADeviceForClient[]> => {
  const { userUuid, client = DB } = options

  const devices = await User2FADeviceRepository.getByUserUuid(userUuid, client)

  return devices.map(to2FADeviceForClient)
}

/**
 * Checks if user has any enabled 2FA devices.
 */
const hasEnabledDevices = async (options: { userUuid: ArenaUuid; client?: BaseProtocol }): Promise<boolean> => {
  const { userUuid, client = DB } = options

  const enabledDevices = await User2FADeviceRepository.getEnabledByUserUuid(userUuid, client)

  return enabledDevices.length > 0
}

/**
 * Gets the enabled 2FA devices of a user, to be passed to verifyLogin.
 */
const getEnabledDevices = async (options: { userUuid: ArenaUuid; client?: BaseProtocol }): Promise<User2FADevice[]> => {
  const { userUuid, client = DB } = options
  return User2FADeviceRepository.getEnabledByUserUuid(userUuid, client)
}

/**
 * Verifies a login attempt with 2FA against any enabled device.
 */
const verifyLogin = async (options: {
  userUuid: ArenaUuid
  token: string
  /** Enabled devices of the user, when already fetched. */
  enabledDevices?: User2FADevice[]
  client?: BaseProtocol
}): Promise<boolean> => {
  const { userUuid, client = DB } = options
  const enabledDevices =
    options.enabledDevices ?? (await User2FADeviceRepository.getEnabledByUserUuid(userUuid, client))

  if (enabledDevices.length === 0) {
    return false
  }

  const trimmedToken = options.token.trim()
  const isTotpToken = totpTokenRegExp.test(trimmedToken)
  const token = isTotpToken ? trimmedToken : normalizeBackupCode(trimmedToken)

  // Check if token matches any enabled device
  for (const device of enabledDevices) {
    const { uuid: deviceUuid, backupCodes, lastUsedTimeStep } = device
    if (isTotpToken) {
      const secret = decryptSecret(device.secret)
      const timeStep = verifyTokenTimeStep({ secret, token, afterTimeStep: lastUsedTimeStep ?? undefined })
      if (timeStep !== null) {
        return User2FADeviceRepository.markTimeStepUsed({ uuid: deviceUuid, timeStep }, client)
      }
    } else {
      const { matched, updatedCodes } = await findAndConsumeBackupCode(backupCodes, token)
      if (matched) {
        // false if a concurrent login consumed the same code first
        return User2FADeviceRepository.replaceBackupCodes(
          { uuid: deviceUuid, expectedBackupCodes: backupCodes, backupCodes: updatedCodes ?? [] },
          client
        )
      }
    }
  }
  return false
}

/**
 * Regenerates backup codes for a specific device.
 */
const regenerateBackupCodes = async (
  options: {
    deviceUuid: ArenaUuid
    userUuid: ArenaUuid
  },
  client: BaseProtocol = DB
): Promise<string[]> => {
  const { deviceUuid, userUuid } = options

  const backupCodes = generateBackupCodes()
  const backupCodesHashed = await hashBackupCodes(backupCodes)

  await updateUserDeviceSafe({ uuid: deviceUuid, userUuid, backupCodes: backupCodesHashed }, client)

  return backupCodes
}

/**
 * Updates a device name.
 */
const updateDeviceName = async (
  options: {
    deviceUuid: ArenaUuid
    deviceName: string
    userUuid: ArenaUuid
  },
  client: BaseProtocol = DB
): Promise<User2FADeviceForClient> => {
  const { deviceUuid, deviceName, userUuid } = options

  const updated = await updateUserDeviceSafe({ uuid: deviceUuid, userUuid, deviceName }, client)

  return to2FADeviceForClient(updated)
}

export const User2FAServiceServer = {
  addDevice,
  verifyDevice,
  removeDevice,
  disableAll,
  countDevices,
  getDevices,
  getDevice,
  hasEnabledDevices,
  getEnabledDevices,
  verifyLogin,
  regenerateBackupCodes,
  updateDeviceName,
}

export type User2FAService = typeof User2FAServiceServer
