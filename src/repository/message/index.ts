import { create } from './create'
import { deleteByUuid } from './delete'
import { count, getAll, getByUuid, getAllSent, getAllSentPushNotifications } from './read'
import { update } from './update'

export const MessageRepository = {
  create,
  deleteByUuid,
  count,
  getAll,
  getAllSent,
  getAllSentPushNotifications,
  getByUuid,
  update,
}
