import bcrypt from 'bcryptjs'
import { generateSync } from 'otplib'

import { DB } from '../../../db'
import { DBMigrator } from '../../../db/dbMigrator'
import { User2FADeviceRepository } from '../../../repository'
import { deleteTestUser, insertTestUser } from '../../../repository/connectedSocket/tests/testUtils'
import { User2FAServiceServer } from '../user2FAService'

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
    await DB.$pool.end()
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

  test('rejects wrong codes', async () => {
    await expect(User2FAServiceServer.verifyLogin({ userUuid, token: '000000' })).resolves.toBe(false)
    await expect(User2FAServiceServer.verifyLogin({ userUuid, token: 'not-a-code' })).resolves.toBe(false)
  })
})
