import { ErrorRequestHandler, Express, NextFunction, Request, Response } from 'express'

import { Logger } from '../../log'
import { Responses } from '../../utils'
import type { ExpressInitializer } from '../expressInitializer'

const logger: Logger = new Logger('Error Middleware')

export const ErrorMiddleware: ExpressInitializer = {
  init(express: Express): void {
    const errorRequestHandler: ErrorRequestHandler = (
      error: Error,
      _request: Request,
      response: Response,
      next: NextFunction
    ) => {
      logger.error(error.stack)
      // the response cannot be changed anymore: let Express close the connection
      if (response.headersSent) {
        next(error)
        return
      }
      Responses.sendError(response, error)
    }
    express.use(errorRequestHandler)
  },
}
