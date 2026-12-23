import { ArenaMessage, MessageNotificationType, MessageStatus } from '@openforis/arena-core'

import { DB } from '../../../db'
import { DBMigrator } from '../../../db/dbMigrator'
import { deleteTestUser, insertTestUser } from '../../connectedSocket/tests/testUtils'
import { MessageRepository } from '../index'

describe('MessageRepository.getAllSentPushNotifications', () => {
  let userUuid: string
  const messages: ArenaMessage[] = []

  const createMessage = async (status: MessageStatus, notificationTypes: MessageNotificationType[]) => {
    const message = await MessageRepository.create({
      status,
      props: { subject: 'test', notificationTypes, targetAppIds: [], targetUserTypes: [] },
      createdByUserUuid: userUuid,
    })
    messages.push(message)
    return message
  }

  beforeAll(async () => {
    await DBMigrator.migrateSchema()
    userUuid = await insertTestUser()
  })

  afterAll(async () => {
    for (const message of messages) {
      await MessageRepository.deleteByUuid(message.uuid)
    }
    await deleteTestUser(userUuid)
    await DB.$pool.end()
  })

  test('returns only the sent messages with the push notification type', async () => {
    const sentPush = await createMessage(MessageStatus.Sent, [MessageNotificationType.PushNotification])
    const sentNotPush = await createMessage(MessageStatus.Sent, [])
    const draftPush = await createMessage(MessageStatus.Draft, [MessageNotificationType.PushNotification])

    const uuids = (await MessageRepository.getAllSentPushNotifications()).map((message) => message.uuid)

    expect(uuids).toContain(sentPush.uuid)
    expect(uuids).not.toContain(sentNotPush.uuid)
    expect(uuids).not.toContain(draftPush.uuid)
  })
})
