import { deleteByTokenHash } from './deleteByTokenHash'
import { deleteExpired } from './deleteExpired'
import { insert } from './insert'

export const UserTempAuthTokenRepository = {
  insert,
  deleteByTokenHash,
  deleteExpired,
}
