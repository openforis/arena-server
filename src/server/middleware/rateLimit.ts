import { Express } from 'express'
import rateLimit from 'express-rate-limit'

import type { ExpressInitializer } from '../expressInitializer'
import { ProcessEnv } from '../../processEnv'
import { ApiEndpoint } from '../../api/endpoint'
import { Logger } from '../../log'

const logger = new Logger('RateLimitMiddleware')

// like express routing: case-insensitive and with an optional trailing slash
const toExactPathRegExp = (path: string): RegExp => new RegExp(`^${path}/?$`, 'i')

const rateLimitedPaths = [
  toExactPathRegExp(ApiEndpoint.auth.login()),
  toExactPathRegExp(ApiEndpoint.auth.loginTemp()),
  toExactPathRegExp(ApiEndpoint.auth.tokenRefresh()),
  // Token is in the path; match any public printable-export download.
  /^\/api\/public\/record-export\/[^/]+\/?$/i,
]

export const RateLimitMiddleware: ExpressInitializer = {
  init(express: Express): void {
    if (!ProcessEnv.rateLimitEnabled) {
      logger.debug('Rate limiting is disabled')
      return
    }
    logger.debug(
      `Rate limiting initialized with windowMs=${ProcessEnv.rateLimitWindowMs} and max=${ProcessEnv.rateLimitRequestsPerWindow}`
    )

    // one limiter (one counter) per path: e.g. token refreshes must not use up the login budget
    for (const rateLimitedPath of rateLimitedPaths) {
      const limiter = rateLimit({
        windowMs: ProcessEnv.rateLimitWindowMs,
        max: ProcessEnv.rateLimitRequestsPerWindow,
        message: {
          status: 429,
          message: 'Too many requests, please try again later.',
        },
      })
      express.use(rateLimitedPath, limiter)
    }
  },
}
