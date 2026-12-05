import { deleteExpired } from './deleteExpired'
import { fetchActiveByUserUuid } from './fetchActiveByUserUuid'
import { getByUuid } from './getByUuid'
import { insert } from './insert'
import { revoke } from './revoke'
import { revokeAll } from './revokeAll'

export const UserRefreshTokenRepository = {
  insert,
  getByUuid,
  fetchActiveByUserUuid,
  revoke,
  revokeAll,
  deleteExpired,
}
