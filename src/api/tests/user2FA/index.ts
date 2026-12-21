import { UUIDs } from '@openforis/arena-core'

import { DB } from '../../../db'
import { User2FADeviceRepository } from '../../../repository'
import { User2FAServiceServer } from '../../../service'
import { ApiEndpoint } from '../../endpoint'
import { mockUser } from '../mock/user'
import { ApiTest } from '../utils/apiTest'

declare global {
  var api: ApiTest
}

const deviceName = 'user 2fa api test'

const getRemoveDevicePath = (deviceUuid: string): string =>
  ApiEndpoint.user2FAAuth.removeDevice().replace(':deviceUuid', deviceUuid)

const addEnabledDevice = async (userUuid: string) => {
  const device = await User2FAServiceServer.addDevice({ userUuid, userEmail: mockUser.email, deviceName })
  await User2FADeviceRepository.update({ uuid: device.uuid, enabled: true })
  return device
}

const user2FATests = (): void =>
  describe('User 2FA devices', () => {
    let userUuid: string

    beforeAll(async () => {
      userUuid = await DB.one(`SELECT uuid FROM "user" WHERE email = $1`, [mockUser.email], (row) => row.uuid)
      // logged in before enabling 2FA (the login would then require the 2FA code)
      await globalThis.api.login()
    })

    afterEach(async () => {
      await DB.none(`DELETE FROM user_2fa_device WHERE device_name = $1`, [deviceName])
    })

    test('removing a device requires a valid 2FA code', async () => {
      const device = await addEnabledDevice(userUuid)

      await globalThis.api.delete(getRemoveDevicePath(device.uuid)).expect(401)
      await globalThis.api.delete(getRemoveDevicePath(device.uuid)).send({ twoFactorToken: '000000' }).expect(401)
      await globalThis.api
        .delete(getRemoveDevicePath(device.uuid))
        .send({ twoFactorToken: device.backupCodes[0] })
        .expect(200)

      await expect(User2FAServiceServer.countDevices({ userUuid })).resolves.toBe(0)
    })

    test('a device not verified yet can be removed without 2FA code when no device is enabled', async () => {
      const device = await User2FAServiceServer.addDevice({ userUuid, userEmail: mockUser.email, deviceName })

      await globalThis.api.delete(getRemoveDevicePath(device.uuid)).expect(200)
    })

    test('disabling all the devices requires a valid 2FA code', async () => {
      const device = await addEnabledDevice(userUuid)

      await globalThis.api.post(ApiEndpoint.user2FAAuth.disableAll()).expect(401)
      await globalThis.api
        .post(ApiEndpoint.user2FAAuth.disableAll())
        .send({ twoFactorToken: device.backupCodes[0] })
        .expect(200)

      await expect(User2FAServiceServer.countDevices({ userUuid })).resolves.toBe(0)
    })

    test('regenerating the backup codes of an unknown device: not found', async () => {
      const path = ApiEndpoint.user2FAAuth.regenerateBackupCodes().replace(':deviceUuid', UUIDs.v4())
      const { body } = await globalThis.api.post(path).expect(404)
      expect(body.key).toBe('appErrors.user2FA.deviceNotFound')
    })
  })

export default user2FATests
