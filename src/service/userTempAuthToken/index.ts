import { cleanupExpired } from './cleanupExpired'
import { create } from './create'
import { revoke } from './revoke'

export type UserTempAuthTokenService = {
  create: typeof create
  revoke: typeof revoke
  cleanupExpired: typeof cleanupExpired
}

export const UserTempAuthTokenServiceServer: UserTempAuthTokenService = {
  create,
  revoke,
  cleanupExpired,
}
