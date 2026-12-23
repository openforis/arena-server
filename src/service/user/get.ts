import { ArenaUser, ArenaUserService, UserStatus } from '@openforis/arena-core'
import { AuthGroupRepository, UserRepository, UserResetPasswordRepository } from '../../repository'

const _initializeUser = async (user: ArenaUser): Promise<ArenaUser> => {
  const { uuid: userUuid, status } = user
  const [authGroups, hasValidResetPassword] = await Promise.all([
    AuthGroupRepository.getMany({ userUuid }),
    status === UserStatus.INVITED ? UserResetPasswordRepository.hasValidResetPassword({ userUuid }) : undefined,
  ])
  return {
    ...user,
    authGroups,
    ...(status === UserStatus.INVITED ? { invitation: { expired: !hasValidResetPassword } } : {}),
  }
}

export const get: ArenaUserService['get'] = async (options) => {
  const user = await UserRepository.get(options)
  if (user) return _initializeUser(user)
  return null
}
