import 'dotenv/config'

import pgPromise from 'pg-promise'
import { Logger } from '../log'
import { ProcessEnv } from '../processEnv'

const logger = new Logger('DB')

const debugOptions = {
  query: (e: pgPromise.IEventContext) => {
    logger.debug(`QUERY: ${e.query}`)
    if (e.params) {
      logger.debug(`PARAMS: ${JSON.stringify(e.params)}`)
    }
  },
}

const initOptions = {
  ...(ProcessEnv.debug ? debugOptions : {}),
}

const pgp = pgPromise(initOptions)

// Timestamp will automatically be converted to UTC time-zone - No need to convert in select queries anymore
// 1114 is OID for timestamp in Postgres
pgp.pg.types.setTypeParser(1114, (str: string) => new Date(`${str} GMT`))

// SSL connection configuration
const sslConfig = ProcessEnv.pgSsl ? { rejectUnauthorized: !ProcessEnv.pgSslAllowUnauthorized } : false

const configCommon = {
  // How long a client is allowed to remain idle before being closed
  idleTimeoutMillis: 30000,
  // How long to wait for a connection from the pool (or a new connection to Postgres) before erroring
  connectionTimeoutMillis: ProcessEnv.pgConnectionTimeoutMillis,
  // Max number of clients in the pool
  max: ProcessEnv.pgPoolMax,
  ssl: sslConfig,
}

const config = ProcessEnv.dbUrl
  ? {
      connectionString: ProcessEnv.dbUrl,
      ...configCommon,
    }
  : {
      user: ProcessEnv.pgUser,
      database: ProcessEnv.pgDatabase,
      password: ProcessEnv.pgPassword,
      host: ProcessEnv.pgHost,
      port: ProcessEnv.pgPort,
      ...configCommon,
    }

export type BaseProtocol<T = any> = pgPromise.IBaseProtocol<T>

export const DB = pgp(config)
