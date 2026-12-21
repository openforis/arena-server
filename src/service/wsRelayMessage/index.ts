import { WsRelayMessageRepository } from '../../repository'

/**
 * WebSocket events too large for a Postgres NOTIFY payload, stored for the other server instances to read them.
 */
export const WsRelayMessageService = {
  insert: (payload: unknown): Promise<string> => WsRelayMessageRepository.insert(payload),
  getById: (id: string): Promise<unknown> => WsRelayMessageRepository.getById(id),
  deleteExpired: (ttlMs: number): Promise<number> => WsRelayMessageRepository.deleteExpired(ttlMs),
}
