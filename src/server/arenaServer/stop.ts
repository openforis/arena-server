import { Server } from 'node:http'

import { DB } from '../../db'
import { Logger } from '../../log'
import { WebSocketServer } from '../../webSocket'

const logger: Logger = new Logger('Arena server')

export const onShutdown = async (): Promise<void> => {
  logger.info(`server shutting down`)
  try {
    await WebSocketServer.shutdown()
  } finally {
    await DB.$pool.end()
  }
}

export const stop = async (server: Server): Promise<void> => {
  const serverClosed = new Promise<Error | undefined>((resolve) => server.close(resolve))
  // closes the WebSocket connections, which would keep the HTTP server from closing; requests in progress can still
  // use the DB, closed only by onShutdown
  await WebSocketServer.shutdown().catch((error) => logger.error(`error shutting down WebSocket server: ${error}`))
  const closeError = await serverClosed
  if (closeError) {
    logger.error(`error closing server: ${closeError}`)
  }
  await onShutdown()
  if (closeError) {
    throw closeError
  }
}
