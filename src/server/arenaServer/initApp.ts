import express, { Express, RequestHandler } from 'express'
import expressFileUpload from 'express-fileupload'
import compression from 'compression'
import cookieParser from 'cookie-parser'

import { ServiceRegistry } from '@openforis/arena-core'

import { ProcessEnv } from '../../processEnv'
import { ArenaApp } from '../arenaApp'
import {
  AuthenticationMiddleware,
  ErrorMiddleware,
  HeaderMiddleware,
  HttpsMiddleware,
  RateLimitMiddleware,
} from '../middleware'
import { Api } from '../../api'

export interface InitAppOptions {
  fileSizeLimit?: number
  bodyParseLimit?: string
  skipPublicSchemaDbMigrations?: boolean
  skipSurveySchemaDbMigrations?: boolean
  // registered before any other middleware (e.g. a request logger that must see the requests rejected by them)
  initialMiddlewares?: RequestHandler[]
}

const defaultOptions: InitAppOptions = {
  fileSizeLimit: ProcessEnv.fileUploadLimit,
  bodyParseLimit: '5000kb',
}

export const initApp = (options: InitAppOptions = defaultOptions): ArenaApp => {
  const { bodyParseLimit, fileSizeLimit, initialMiddlewares = [] } = { ...defaultOptions, ...options }
  const app: Express = express()

  if (ProcessEnv.trustProxyHops > 0) {
    // behind a proxy (e.g. Heroku, AWS ELB, Nginx): req.ip is the client IP (rate limits, sign-in country)
    app.set('trust proxy', ProcessEnv.trustProxyHops)
  }

  for (const middleware of initialMiddlewares) {
    app.use(middleware)
  }

  if (ProcessEnv.useHttps) {
    HttpsMiddleware.init(app)
  }

  RateLimitMiddleware.init(app)

  app.use(express.json({ limit: bodyParseLimit }))

  app.use(
    expressFileUpload({
      limits: { fileSize: fileSizeLimit },
      abortOnLimit: true,
      useTempFiles: true,
      tempFileDir: ProcessEnv.tempFolder,
    })
  )
  app.use(compression({ threshold: 512 }))

  app.use(cookieParser())

  HeaderMiddleware.init(app)

  AuthenticationMiddleware.init(app)

  Api.init(app)

  ErrorMiddleware.init(app)

  return { express: app, serviceRegistry: ServiceRegistry.getInstance() }
}
