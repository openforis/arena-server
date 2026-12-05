import { deleteOlderThan } from './deleteOlderThan'
import { fetchByUserUuid } from './fetchByUserUuid'
import { insert } from './insert'

export type { UserSignInInsertParams } from './insert'

export const UserSignInRepository = {
  insert,
  fetchByUserUuid,
  deleteOlderThan,
}
