import { Server } from 'node:http'
import { Socket, Server as SocketServer } from 'socket.io'

import {
  ServiceRegistry,
  ServiceType,
  ArenaUserAuthTokenPayload,
  ArenaUserAuthTokenService,
  ArenaUuid,
} from '@openforis/arena-core'

import { ClusterBus, ClusterEvent, runWithClusterLock } from '../clusterBus'
import { ConnectedSocketService } from '../service'
import { isAccessTokenPayload } from '../service/userAuthToken'
import { recordUserAppUsage, sanitizeAppInfo, UserAppUsageType } from '../service/userAccess'
import { Logger } from '../log'
import { ProcessEnv } from '../processEnv'
import type { ArenaApp } from '../server/arenaApp'
import { getClientIpAddress } from '../utils'
import { WebSocketEvent } from './event'

// ClusterEvent.targetType values used for WebSocket delivery - opaque to ClusterBus itself.
enum ClusterEventTargetType {
  socket = 'socket',
  user = 'user',
}

// How often this dyno refreshes last_seen_at for the sockets it holds.
const HEARTBEAT_INTERVAL_MS = 30_000
// How often (at most, cluster-wide - see runWithClusterLock) stale connected_socket rows are pruned.
const TTL_SWEEP_INTERVAL_MS = 60_000
// A socket not heartbeat-refreshed for this long is assumed to belong to a dyno that died
// without a clean disconnect (SIGKILL/OOM/crash) - generous multiple of HEARTBEAT_INTERVAL_MS.
const CONNECTED_SOCKET_STALE_AFTER_MS = 4 * HEARTBEAT_INTERVAL_MS
const TTL_SWEEP_LOCK_NAME = 'connected-socket-ttl-sweep'

export class WebSocketServer {
  private static readonly logger: Logger = new Logger(`WebSocketServer`)
  private static readonly socketsById = new Map<string, Socket>()
  private static readonly socketIdsByUserUuid = new Map<ArenaUuid, Set<string>>()
  private static heartbeatInterval: NodeJS.Timeout | null = null
  private static ttlSweepInterval: NodeJS.Timeout | null = null
  private static socketServer: SocketServer | null = null
  private static shuttingDown = false

  private static readonly verifyAuthToken = ({ socket }: { socket: Socket }): string | null => {
    const { token } = socket.handshake.auth ?? {}
    if (!token) {
      WebSocketServer.logger.error(`authentication token not found in handshake for socket ${socket.id}`)
      socket.disconnect()
      return null
    }
    try {
      const service: ArenaUserAuthTokenService = ServiceRegistry.getInstance().getService(ServiceType.userAuthToken)
      const jwtPayload: ArenaUserAuthTokenPayload = service.verifyAuthToken(token)
      if (!isAccessTokenPayload(jwtPayload)) throw new Error('not an access token')
      const { userUuid } = jwtPayload
      return userUuid
    } catch (error) {
      WebSocketServer.logger.error(`authentication token validation error: ${error}`)
      socket.disconnect()
      return null
    }
  }

  static async init(_app: ArenaApp, server: Server): Promise<void> {
    const socketServer = new SocketServer(server)
    WebSocketServer.socketServer = socketServer
    WebSocketServer.shuttingDown = false

    ClusterBus.onEvent(WebSocketServer.onClusterEvent)
    // Must be awaited: notifyUser/notifySocket rely on this dyno receiving its own NOTIFY
    // (see onClusterEvent) for local delivery. Publishing before LISTEN is active would
    // silently drop notifications for sockets connected to this dyno. Errors are swallowed
    // (logged only) so a cluster bus outage doesn't prevent the HTTP server from starting.
    await ClusterBus.init().catch((error) => WebSocketServer.logger.error(`error initializing cluster bus: ${error}`))

    socketServer.on(WebSocketEvent.connection, (socket) => {
      const userUuid = WebSocketServer.verifyAuthToken({ socket })

      const socketDetails = `ID: ${socket.id} - User UUID: ${userUuid}`
      WebSocketServer.logger.debug(`socket connected (${socketDetails})`)

      if (!userUuid) {
        return
      }

      // Attach userUuid to socket data for later use
      socket.data.userUuid = userUuid

      WebSocketServer.addSocket(userUuid, socket)

      void recordUserAppUsage({
        userUuid,
        type: UserAppUsageType.connection,
        appInfo: socket.handshake.auth?.appInfo,
        ipAddress: getClientIpAddress({
          remoteAddress: socket.handshake.address,
          forwardedFor: socket.handshake.headers['x-forwarded-for'],
          trustProxyHops: ProcessEnv.trustProxyHops,
        }),
        userAgent: socket.handshake.headers['user-agent'],
      })

      socket.on(WebSocketEvent.disconnect, () => {
        WebSocketServer.logger.debug(`socket disconnected (${socketDetails})`)
        WebSocketServer.deleteSocket(userUuid, socket.id)
      })
    })

    WebSocketServer.startMaintenanceTasks()
  }

  /**
   * Removes this dyno's own presence rows and stops delivering/broadcasting.
   * Call on graceful shutdown (SIGTERM) - a crashed/killed dyno instead relies on the TTL sweep.
   */
  static async shutdown(): Promise<void> {
    if (WebSocketServer.shuttingDown) return
    WebSocketServer.shuttingDown = true

    if (WebSocketServer.heartbeatInterval) clearInterval(WebSocketServer.heartbeatInterval)
    if (WebSocketServer.ttlSweepInterval) clearInterval(WebSocketServer.ttlSweepInterval)
    WebSocketServer.heartbeatInterval = null
    WebSocketServer.ttlSweepInterval = null

    const socketIds = Array.from(WebSocketServer.socketsById.keys())

    // their open connections would keep the HTTP server from closing; not socketServer.close(): it waits for the HTTP
    // server close event, already emitted when called by terminus
    WebSocketServer.socketServer?.disconnectSockets(true)
    WebSocketServer.socketServer?.engine.close()
    WebSocketServer.socketServer = null

    try {
      await ConnectedSocketService.unregisterMany(socketIds)
    } catch (error) {
      WebSocketServer.logger.error(`error removing connected_socket rows on shutdown: ${error}`)
    }

    await ClusterBus.shutdown()
  }

  static notifySocket(socketId: string, eventType: string, message: any): boolean {
    const socket = WebSocketServer.socketsById.get(socketId)

    if (socket) {
      socket.emit(eventType, message)
      return true
    }
    // Not held by this dyno: it may be connected to another one - broadcast and let its
    // owner (if any) deliver. Best effort; the return value reflects local delivery only,
    // preserving the pre-existing "false means self-heal/remove stale association" contract.
    WebSocketServer.logger.debug(`socket with ID ${socketId} not found locally, broadcasting to cluster`)
    ClusterBus.publish({
      targetType: ClusterEventTargetType.socket,
      targetId: socketId,
      eventType,
      message,
    }).catch((error) => WebSocketServer.logger.error(`error broadcasting to socket ${socketId}: ${error}`))
    return false
  }

  static notifyUser(userUuid: ArenaUuid, eventType: string, message: any): void {
    // Always broadcast rather than special-casing "no local sockets for this user": a user can
    // have sockets open on more than one dyno at once (multiple tabs/devices). Postgres delivers
    // NOTIFY to every session listening on the channel, including this dyno's own - so local
    // delivery happens through the same onClusterEvent path as every other dyno's, exactly once
    // per socket.
    ClusterBus.publish({
      targetType: ClusterEventTargetType.user,
      targetId: userUuid,
      eventType,
      message,
    }).catch((error) => WebSocketServer.logger.error(`error broadcasting to user ${userUuid}: ${error}`))
  }

  static async isSocketConnected(socketId: string): Promise<boolean> {
    if (WebSocketServer.socketsById.has(socketId)) return true
    return ConnectedSocketService.isConnected(socketId)
  }

  private static readonly onClusterEvent = (event: ClusterEvent): void => {
    const { targetType, targetId, eventType, message } = event

    if (targetType === ClusterEventTargetType.socket) {
      WebSocketServer.socketsById.get(targetId)?.emit(eventType, message)
    } else if (targetType === ClusterEventTargetType.user) {
      WebSocketServer.socketIdsByUserUuid.get(targetId)?.forEach((socketId) => {
        WebSocketServer.socketsById.get(socketId)?.emit(eventType, message)
      })
    }
  }

  private static addSocket(userUuid: ArenaUuid, socket: Socket): void {
    WebSocketServer.socketsById.set(socket.id, socket)

    if (!WebSocketServer.socketIdsByUserUuid.has(userUuid)) {
      WebSocketServer.socketIdsByUserUuid.set(userUuid, new Set())
    }
    const socketIds = WebSocketServer.socketIdsByUserUuid.get(userUuid)
    socketIds?.add(socket.id)

    const appInfo = sanitizeAppInfo(socket.handshake.auth?.appInfo)
    ConnectedSocketService.register({ socketId: socket.id, userUuid, appInfo }).catch((error) =>
      WebSocketServer.logger.error(`error persisting connected socket ${socket.id}: ${error}`)
    )
  }

  private static deleteSocket(userUuid: ArenaUuid, socketId: string): void {
    WebSocketServer.socketsById.delete(socketId)

    const userSocketIds = WebSocketServer.socketIdsByUserUuid.get(userUuid)
    if (userSocketIds) {
      userSocketIds.delete(socketId)

      if (userSocketIds.size === 0) {
        WebSocketServer.socketIdsByUserUuid.delete(userUuid)
      }
    }

    // on shutdown the rows of all the sockets are removed at once
    if (WebSocketServer.shuttingDown) return

    ConnectedSocketService.unregister(socketId).catch((error) =>
      WebSocketServer.logger.error(`error removing connected socket ${socketId}: ${error}`)
    )
  }

  private static startMaintenanceTasks(): void {
    WebSocketServer.heartbeatInterval = setInterval(() => {
      const socketIds = Array.from(WebSocketServer.socketsById.keys())
      if (socketIds.length === 0) return
      ConnectedSocketService.touchMany(socketIds).catch((error) =>
        WebSocketServer.logger.error(`error sending heartbeat: ${error}`)
      )
    }, HEARTBEAT_INTERVAL_MS)
    WebSocketServer.heartbeatInterval.unref()

    WebSocketServer.ttlSweepInterval = setInterval(() => {
      runWithClusterLock({
        lockName: TTL_SWEEP_LOCK_NAME,
        fn: async () => {
          const deletedCount = await ConnectedSocketService.deleteStale(CONNECTED_SOCKET_STALE_AFTER_MS)
          if (deletedCount > 0) {
            WebSocketServer.logger.debug(`pruned ${deletedCount} stale connected_socket row(s)`)
          }
        },
      }).catch((error) => WebSocketServer.logger.error(`error running connected_socket TTL sweep: ${error}`))
    }, TTL_SWEEP_INTERVAL_MS)
    WebSocketServer.ttlSweepInterval.unref()
  }
}
