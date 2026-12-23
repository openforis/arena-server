import type { ArenaUuid } from '@openforis/arena-core'
export type UserTempAuthToken = {
  userUuid: ArenaUuid
  dateCreated: Date
  dateExpiresAt: Date
}

export type UserTempAuthTokenStored = UserTempAuthToken & {
  tokenHash: string
}

export type UserTempAuthTokenForClient = UserTempAuthToken & {
  token: string // Plain token returned only once to the client
}
