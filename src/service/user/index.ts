import { ArenaUserService } from '@openforis/arena-core'

import { get } from './get'
import { updateUserPrefs } from './updateUserPrefs'

// only the methods used by the server; the app registers its own complete service
export const UserServiceServer: Pick<ArenaUserService, 'get' | 'updateUserPrefs'> = {
  get,
  updateUserPrefs,
}
