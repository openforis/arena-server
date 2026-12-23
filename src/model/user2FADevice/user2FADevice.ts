import type { ArenaUuid } from '@openforis/arena-core'
export type User2FADevice = {
  uuid: ArenaUuid
  userUuid: ArenaUuid
  deviceName: string
  secret: string
  enabled: boolean
  backupCodes: string[]
  lastUsedTimeStep?: number | null // TOTP time step of the last accepted code (codes at or before it are rejected)
  dateCreated: Date
  dateModified: Date
}

export type User2FADeviceForClient = Omit<User2FADevice, 'secret' | 'backupCodes' | 'lastUsedTimeStep'>

export type User2FADeviceForClientFirstTimeSetup = User2FADeviceForClient & {
  backupCodes: string[] // Plain backup codes are only returned at setup time (not stored in DB in plain form)
  otpAuthUrl: string // OTP auth URL is only returned at setup time (for QR code generation)
  secret: string // Plain secret is only returned at setup time (for users who want to enter it manually instead of using QR code)
}
