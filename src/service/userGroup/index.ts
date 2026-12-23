import { ArenaService, ArenaUserGroup, ArenaUserGroupProps, ArenaUuid } from '@openforis/arena-core'
import { BaseProtocol, DB } from '../../db'
import { UserGroupMember, UserGroupRepository } from '../../repository/userGroup'

const {
  count,
  getAll,
  getByUuid,
  getManyByUser,
  insert,
  update,
  updateProps,
  removeReadableGroupUuid,
  deleteItem: deleteItemRepository,
  addMember,
  removeMember,
  getMembers,
} = UserGroupRepository

// the deleted group is also removed from the readable groups of the other groups of the survey
const deleteItem = (params: { uuid: ArenaUuid }, client: BaseProtocol = DB): Promise<ArenaUserGroup | null> =>
  client.tx(async (t) => {
    const deleted = await deleteItemRepository(params, t)
    if (deleted?.surveyUuid) {
      await removeReadableGroupUuid({ surveyUuid: deleted.surveyUuid, groupUuid: params.uuid }, t)
    }
    return deleted
  })

export interface UserGroupService extends ArenaService {
  count(params: { surveyUuid: ArenaUuid }, client?: BaseProtocol): Promise<number>
  getAll(params: { surveyUuid: ArenaUuid }, client?: BaseProtocol): Promise<ArenaUserGroup[]>
  getByUuid(params: { uuid: ArenaUuid }, client?: BaseProtocol): Promise<ArenaUserGroup | null>
  getManyByUser(
    params: { userUuid: ArenaUuid; surveyUuid?: ArenaUuid },
    client?: BaseProtocol
  ): Promise<ArenaUserGroup[]>
  insert(
    params: { surveyUuid: ArenaUuid; item: Partial<ArenaUserGroup> },
    client?: BaseProtocol
  ): Promise<ArenaUserGroup>
  update(params: { uuid: ArenaUuid; props: ArenaUserGroupProps }, client?: BaseProtocol): Promise<ArenaUserGroup>
  updateProps(
    params: { uuid: ArenaUuid; props: Partial<ArenaUserGroupProps> },
    client?: BaseProtocol
  ): Promise<ArenaUserGroup>
  deleteItem(params: { uuid: ArenaUuid }, client?: BaseProtocol): Promise<ArenaUserGroup | null>
  addMember(params: { groupUuid: ArenaUuid; userUuid: ArenaUuid }, client?: BaseProtocol): Promise<null>
  removeMember(params: { groupUuid: ArenaUuid; userUuid: ArenaUuid }, client?: BaseProtocol): Promise<null>
  getMembers(params: { groupUuid: ArenaUuid }, client?: BaseProtocol): Promise<UserGroupMember[]>
}

export const UserGroupServiceServer: UserGroupService = {
  count,
  getAll,
  getByUuid,
  getManyByUser,
  insert,
  update,
  updateProps,
  deleteItem,
  addMember,
  removeMember,
  getMembers,
}
