import { ArenaService, ArenaMessage, Messages, ArenaUser, ArenaUuid } from '@openforis/arena-core'

import { BaseProtocol } from '../../db'
import { MessageRepository } from '../../repository/message'

const { create, count, deleteByUuid, getAll, getAllSent, getByUuid, update } = MessageRepository

export interface MessageService extends ArenaService {
  create(message: Partial<ArenaMessage>, client?: BaseProtocol): Promise<ArenaMessage>

  deleteByUuid(uuid: ArenaUuid, client?: BaseProtocol): Promise<ArenaMessage | null>

  count(client?: BaseProtocol): Promise<number>

  getAll(client?: BaseProtocol): Promise<ArenaMessage[]>

  getAllSent(client?: BaseProtocol): Promise<ArenaMessage[]>

  getNotifiedToUser(user: ArenaUser, client?: BaseProtocol): Promise<ArenaMessage[]>

  getByUuid(uuid: ArenaUuid, client?: BaseProtocol): Promise<ArenaMessage | null>

  update(
    uuid: ArenaUuid,
    message: Partial<Omit<ArenaMessage, 'uuid' | 'createdByUserUuid' | 'dateCreated' | 'dateModified'>>,
    client?: BaseProtocol
  ): Promise<ArenaMessage>
}

const getNotifiedToUser = async (user: ArenaUser, client?: BaseProtocol): Promise<ArenaMessage[]> => {
  // the notification type is filtered in the query; the targeted users depend on the user's groups (arena-core)
  const messages = await MessageRepository.getAllSentPushNotifications(client)
  return messages.filter(Messages.isTargetingUser(user)).map((message) => Messages.clearHiddenProps(message))
}

export const MessageServiceServer: MessageService = {
  create,
  deleteByUuid,
  count,
  getAll,
  getAllSent,
  getNotifiedToUser,
  getByUuid,
  update,
}
