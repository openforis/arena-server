import type { ArenaAppInfo, ArenaUuid } from '@openforis/arena-core'

import { ConnectedSocketRepository } from '../../repository'

/**
 * Sockets connected to any server instance, shared through the DB so that every instance can check them.
 */
export const ConnectedSocketService = {
  register: (params: { socketId: string; userUuid: ArenaUuid; appInfo?: ArenaAppInfo | null }): Promise<void> =>
    ConnectedSocketRepository.upsert(params),
  unregister: (socketId: string): Promise<void> => ConnectedSocketRepository.remove(socketId),
  unregisterMany: (socketIds: string[]): Promise<void> => ConnectedSocketRepository.removeMany(socketIds),
  touchMany: (socketIds: string[]): Promise<void> => ConnectedSocketRepository.touchMany(socketIds),
  isConnected: (socketId: string): Promise<boolean> => ConnectedSocketRepository.exists(socketId),
  deleteStale: (staleAfterMs: number): Promise<number> => ConnectedSocketRepository.deleteStale(staleAfterMs),
}
