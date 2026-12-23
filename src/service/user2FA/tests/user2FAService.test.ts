import bcrypt from 'bcryptjs'
import { generateSync } from 'otplib'

import { DB } from '../../../db'
import { DBMigrator } from '../../../db/dbMigrator'
import { User2FADeviceRepository } from '../../../repository'
import { deleteTestUser, insertTestUser } from '../../../repository/connectedSocket/tests/testUtils'
import { User2FAServiceServer } from '../user2FAService'

afterAll(async () => {
  await DB.$pool.end()
})

describe('User2FAService.verifyLogin', () => {
  // own user: 2FA enabled on the user of the API tests (running in parallel) would make their logins fail
  let userUuid: string
  let userEmail: string
  let secret: string
  let backupCodes: string[]

  beforeAll(async () => {
    await DBMigrator.migrateSchema()
    userUuid = await insertTestUser()
    userEmail = await DB.one('SELECT email FROM "user" WHERE uuid = $1', [userUuid], (row) => row.email)

    const device = await User2FAServiceServer.addDevice({ userUuid, userEmail, deviceName: 'test' })
    secret = device.secret
    backupCodes = device.backupCodes
    await User2FADeviceRepository.update({ uuid: device.uuid, enabled: true })
  })

  afterAll(async () => {
    await deleteTestUser(userUuid)
  })

  test('accepts a TOTP code once and rejects its replay', async () => {
    const token = generateSync({ secret })

    await expect(User2FAServiceServer.verifyLogin({ userUuid, token })).resolves.toBe(true)
    await expect(User2FAServiceServer.verifyLogin({ userUuid, token })).resolves.toBe(false)
  })

  test('checks a TOTP code without comparing it with the (slow to check) backup codes', async () => {
    const compareSpy = jest.spyOn(bcrypt, 'compare')
    try {
      await User2FAServiceServer.verifyLogin({ userUuid, token: '000000' })
      expect(compareSpy).not.toHaveBeenCalled()
    } finally {
      compareSpy.mockRestore()
    }
  })

  test('accepts a backup code once, even with concurrent logins', async () => {
    const token = backupCodes[0]

    const results = await Promise.all([
      User2FAServiceServer.verifyLogin({ userUuid, token }),
      User2FAServiceServer.verifyLogin({ userUuid, token }),
    ])
    expect(results.filter(Boolean)).toHaveLength(1)

    await expect(User2FAServiceServer.verifyLogin({ userUuid, token })).resolves.toBe(false)
  })

  test('accepts a backup code in lower case and without dashes', async () => {
    const token = backupCodes[1].replaceAll('-', '').toLowerCase()

    await expect(User2FAServiceServer.verifyLogin({ userUuid, token: ` ${token} ` })).resolves.toBe(true)
  })

  test('does not compare a token that is not a backup code with the backup codes', async () => {
    const compareSpy = jest.spyOn(bcrypt, 'compare')
    try {
      await User2FAServiceServer.verifyLogin({ userUuid, token: 'not-a-code' })
      expect(compareSpy).not.toHaveBeenCalled()
    } finally {
      compareSpy.mockRestore()
    }
  })

  test('rejects wrong codes', async () => {
    await expect(User2FAServiceServer.verifyLogin({ userUuid, token: '000000' })).resolves.toBe(false)
    await expect(User2FAServiceServer.verifyLogin({ userUuid, token: 'not-a-code' })).resolves.toBe(false)
  })
})

describe('User2FAService device updates', () => {
  let userUuid: string
  let otherUserUuid: string
  let deviceUuid: string

  beforeAll(async () => {
    await DBMigrator.migrateSchema()
    userUuid = await insertTestUser()
    // other email: test users emails are based on the current time
    otherUserUuid = await DB.one(
      `INSERT INTO "user" (email, status) VALUES ($1, 'ACCEPTED') RETURNING uuid`,
      [`user2fa-other-${Date.now()}@openforis-arena.org`],
      (row) => row.uuid
    )
    const userEmail = await DB.one('SELECT email FROM "user" WHERE uuid = $1', [userUuid], (row) => row.email)
    const device = await User2FAServiceServer.addDevice({ userUuid, userEmail, deviceName: 'test' })
    deviceUuid = device.uuid
  })

  afterAll(async () => {
    await deleteTestUser(userUuid)
    await deleteTestUser(otherUserUuid)
  })

  test('updates the name of a device of the user', async () => {
    const device = await User2FAServiceServer.updateDeviceName({ deviceUuid, deviceName: 'renamed', userUuid })

    expect(device.deviceName).toBe('renamed')
  })

  test('does not update a device of another user', async () => {
    await expect(
      User2FAServiceServer.updateDeviceName({ deviceUuid, deviceName: 'other', userUuid: otherUserUuid })
    ).rejects.toThrow('appErrors.user2FA.deviceNotFound')
    await expect(User2FAServiceServer.regenerateBackupCodes({ deviceUuid, userUuid: otherUserUuid })).rejects.toThrow(
      'appErrors.user2FA.deviceNotFound'
    )
  })

  test('regenerates the backup codes of a device of the user', async () => {
    const backupCodes = await User2FAServiceServer.regenerateBackupCodes({ deviceUuid, userUuid })

    expect(backupCodes).toHaveLength(8)
  })
})
