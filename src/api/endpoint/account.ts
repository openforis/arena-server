import { getApiPath } from './common'

export const account = {
  signIns: (): string => getApiPath('account', 'sign-ins'),
  sessions: (): string => getApiPath('account', 'sessions'),
}
