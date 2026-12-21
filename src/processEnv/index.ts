import os from 'node:os'
import path from 'node:path'

const defaultPgPort = 5432

const removeTrailingSlashes = (value: string): string => {
  let result = value
  while (result.endsWith('/')) result = result.slice(0, -1)
  return result
}

const isTrue = (val: any): boolean => String(val).toLocaleLowerCase() === 'true' || String(val) === '1'

// proxies between the clients and the server (default 1 with USE_HTTPS, behind a proxy terminating TLS)
const getTrustProxyHops = (env: NodeJS.ProcessEnv): number => {
  const hops = Number(env.TRUST_PROXY_HOPS)
  if (env.TRUST_PROXY_HOPS && Number.isInteger(hops) && hops >= 0) return hops
  return isTrue(env.USE_HTTPS) ? 1 : 0
}

const getJson = (val: string | undefined): unknown => {
  if (!val) return undefined
  try {
    return JSON.parse(String(val))
  } catch {
    return undefined
  }
}

const decodeURIComponentSafe = (value: string): string => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

const parseDbUrl = (
  dbUrl: string | undefined
):
  | {
      pgUser?: string
      pgPassword?: string
      pgHost?: string
      pgPort?: string
      pgDatabase?: string
    }
  | undefined => {
  if (!dbUrl) return undefined

  try {
    const url = new URL(dbUrl)
    if (!['postgres:', 'postgresql:'].includes(url.protocol)) return undefined

    const dbPath = url.pathname.replace(/^\/+/, '')

    return {
      pgUser: url.username ? decodeURIComponentSafe(url.username) : undefined,
      pgPassword: url.password ? decodeURIComponentSafe(url.password) : undefined,
      pgHost: url.hostname ? url.hostname.replace(/^\[(.*)]$/, '$1') : undefined,
      pgPort: url.port || undefined,
      pgDatabase: dbPath ? decodeURIComponentSafe(dbPath) : undefined,
    }
  } catch {
    const fallbackRegex = /^postgres(?:ql)?:\/\/([^:]+):([^@]+)@(\[[^\]]+]|[^:/?#]+)(?::(\d+))?\/([^?#]+)/i
    const fallbackMatch = fallbackRegex.exec(dbUrl)

    if (!fallbackMatch) return undefined

    return {
      pgUser: decodeURIComponentSafe(fallbackMatch[1]),
      pgPassword: decodeURIComponentSafe(fallbackMatch[2]),
      pgHost: fallbackMatch[3].replace(/^\[(.*)]$/, '$1'),
      pgPort: fallbackMatch[4],
      pgDatabase: decodeURIComponentSafe(fallbackMatch[5]),
    }
  }
}

export enum NodeEnv {
  development = 'development',
  production = 'production',
  test = 'test',
}

const nodeEnvsAllowingSecretFallbacks = new Set<string>([NodeEnv.development, NodeEnv.test])

// dev/test fallbacks are public (they are in this repo): use them only when NODE_ENV is explicitly development or test,
// so that a deployment with a missing or misconfigured NODE_ENV cannot start with them
const getSecret = (env: NodeJS.ProcessEnv, name: string, devFallback: string): string => {
  const value = env[name]
  if (value) return value
  if (!env.NODE_ENV || !nodeEnvsAllowingSecretFallbacks.has(env.NODE_ENV)) {
    throw new Error(`${name} environment variable is required unless NODE_ENV is development or test`)
  }
  return devFallback
}

export const buildProcessEnv = (env: NodeJS.ProcessEnv = process.env) => {
  const dbUrl = env.DATABASE_URL
  const parsedDbUrl = parseDbUrl(dbUrl)
  const pgUser = parsedDbUrl?.pgUser ?? env.PGUSER
  const pgPassword = parsedDbUrl?.pgPassword ?? env.PGPASSWORD
  const pgHost = parsedDbUrl?.pgHost ?? env.PGHOST
  const pgPort = parsedDbUrl?.pgPort ?? env.PGPORT
  const pgDatabase = parsedDbUrl?.pgDatabase ?? env.PGDATABASE

  const fileStorageAwsAccessKey = env.FILE_STORAGE_AWS_ACCESS_KEY
  const fileStorageAwsSecretAccessKey = env.FILE_STORAGE_AWS_SECRET_ACCESS_KEY
  const fileStorageAwsS3BucketName = env.FILE_STORAGE_AWS_S3_BUCKET_NAME
  const fileStorageAwsS3BucketRegion = env.FILE_STORAGE_AWS_S3_BUCKET_REGION
  const fileStorageAwsEnabled = Boolean(
    fileStorageAwsAccessKey &&
    fileStorageAwsSecretAccessKey &&
    fileStorageAwsS3BucketName &&
    fileStorageAwsS3BucketRegion
  )

  return {
    arenaRoot: env.ARENA_ROOT,
    arenaDist: env.ARENA_DIST,
    arenaPort: env.PORT || env.ARENA_PORT || '9090',

    // Instance identity (used to avoid collisions between instances in multi-dyno/auto-scaling deployments)
    instanceId: env.DYNO || env.HOSTNAME || os.hostname(),

    debug: env.DEBUG === 'true',
    nodeEnv: env.NODE_ENV || NodeEnv.development,
    tempFolder: env.TEMP_FOLDER || path.resolve('.tmp/arena_upload'),
    buildReport: isTrue(env.BUILD_REPORT),

    // Application Version
    applicationVersion: env.APP_VERSION ?? '2.0.0',

    // DB
    dbUrl,
    pgUser,
    pgPassword,
    pgHost,
    pgPort: Number(pgPort) || defaultPgPort,
    pgDatabase,
    pgSsl: isTrue(env.PGSSL),
    pgSslAllowUnauthorized: isTrue(env.PGSSL_ALLOW_UNAUTHORIZED),
    pgConnectionTimeoutMillis: Number.isFinite(Number(env.PG_CONNECTION_TIMEOUT_MILLIS))
      ? Number(env.PG_CONNECTION_TIMEOUT_MILLIS)
      : 30000,
    pgPoolMax: Number(env.PG_POOL_MAX) > 0 ? Number(env.PG_POOL_MAX) : 30,
    disableDbMigrations: isTrue(env.DISABLE_DB_MIGRATIONS),

    // Express
    useHttps: isTrue(env.USE_HTTPS),
    trustProxyHops: getTrustProxyHops(env),
    fileUploadLimit: Number(env.FILE_UPLOAD_LIMIT) || 1024 ** 3,

    // Email
    emailService: env.EMAIL_SERVICE || 'sendgrid',
    emailFrom: env.EMAIL_FROM,
    emailAuthUser: env.EMAIL_AUTH_USER,
    emailAuthPassword: env.EMAIL_AUTH_PASSWORD,
    emailTransportOptions: getJson(env.EMAIL_TRANSPORT_OPTIONS),
    sendGridApiKey: env.SENDGRID_API_KEY,
    emailAmazonSESHost: env.EMAIL_AMAZON_SES_HOST,
    emailAmazonSESPort: Number(env.EMAIL_AMAZON_SES_PORT) || 465,

    // Analysis
    analysisOutputDir: env.ANALYSIS_OUTPUT_DIR,

    // Rate limiting
    rateLimitEnabled: isTrue(env.RATE_LIMIT_ENABLED),
    rateLimitWindowMs: Number(env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
    rateLimitRequestsPerWindow: Number(env.RATE_LIMIT_REQUESTS_PER_WINDOW) || 100,
    // Login rate limiting (failed attempts only): enabled unless RATE_LIMIT_LOGIN_ENABLED is false
    loginRateLimitEnabled: isTrue(env.RATE_LIMIT_LOGIN_ENABLED ?? 'true'),
    loginRateLimitWindowMs: Number(env.RATE_LIMIT_LOGIN_WINDOW_MS) || 15 * 60 * 1000,
    loginRateLimitMaxFailedAttemptsPerIp: Number(env.RATE_LIMIT_LOGIN_MAX_FAILED_ATTEMPTS_PER_IP) || 50,
    loginRateLimitMaxFailedAttemptsPerAccount: Number(env.RATE_LIMIT_LOGIN_MAX_FAILED_ATTEMPTS_PER_ACCOUNT) || 10,

    // Logging
    disableLogging: env.NODE_ENV === 'test' && isTrue(env.DISABLE_LOGS),
    logFolder: env.LOG_FOLDER || env.LOG_DIR || env.LOGS_FOLDER || './logs',
    logMaxSizeBytes: Number(env.LOG_MAX_SIZE_BYTES) || 10 * 1024 * 1024,
    logRetentionDays: Number(env.LOG_RETENTION_DAYS) || 7,
    logUploadIntervalMs: Number(env.LOG_UPLOAD_INTERVAL_MS) || 60 * 1000,
    logS3Prefix: env.LOG_S3_PREFIX || 'logs',
    logS3Enabled: isTrue(env.LOG_S3_ENABLED) && fileStorageAwsEnabled,

    // RStudio Server
    rStudioDownloadServerUrl: env.RSTUDIO_DOWNLOAD_SERVER_URL,
    rStudioServerUrl: env.RSTUDIO_SERVER_URL,
    rStudioPoolServerURL: env.RSTUDIO_POOL_SERVER_URL,
    rStudioPoolServiceKey: env.RSTUDIO_POOL_SERVICE_KEY,

    // ReCaptcha
    reCaptchaEnabled: isTrue(env.RECAPTCHA_ENABLED),
    reCaptchaSiteKey: env.RECAPTCHA_SITE_KEY,
    reCaptchaSecretKey: env.RECAPTCHA_SECRET_KEY,

    // Map
    mapApiKeyPlanet: env.MAP_API_KEY_PLANET,

    // Security
    userAuthTokenSecret: getSecret(env, 'USER_AUTH_TOKEN_SECRET', 'user-auth-token-secret'),
    user2FASecret: getSecret(env, 'USER_2FA_SECRET', 'user-2fa-secret'),

    // External login providers
    // public base URL of the app (e.g. https://arena.example.org): used to build the providers redirect URIs
    arenaPublicUrl: removeTrailingSlashes(env.ARENA_PUBLIC_URL ?? ''),
    // 64 hex chars (32 bytes): encryption key of the client secrets of the providers stored in the DB
    authProviderSecretEncryptionKey: env.AUTH_PROVIDER_SECRET_ENCRYPTION_KEY,
    // path of a JSON file, or inline JSON, with the providers defined by the server configuration
    authProvidersConfig: env.AUTH_PROVIDERS_CONFIG,

    // SYSTEM ADMIN USER
    adminEmail: env.ADMIN_EMAIL,
    adminPassword: env.ADMIN_PASSWORD,
    allowUserAccessRequest: isTrue(env.ALLOW_USER_ACCESS_REQUEST ?? 'true'),

    // File storage
    fileStoragePath: env.FILE_STORAGE_PATH,
    fileStorageAwsEnabled,
    fileStorageAwsAccessKey,
    fileStorageAwsSecretAccessKey,
    fileStorageAwsS3BucketName,
    fileStorageAwsS3BucketRegion,

    // Job queue
    jobQueueConcurrency: Number(env.JOB_QUEUE_CONCURRENCY) || 3,

    // WHISP
    whispApiKey: env.WHISP_API_KEY,

    // Activity log
    activityLogDisabled: isTrue(env.ACTIVITY_LOG_DISABLED),

    // Experimental features
    experimentalFeatures: isTrue(env.EXPERIMENTAL_FEATURES),

    // ===== AI =====
    aiFeaturesEnabled: isTrue(env.AI_FEATURES_ENABLED ?? 'false'),
    aiFeatureFlags: getJson(env.AI_FEATURE_FLAGS),
    aiDefaultProvider: env.AI_DEFAULT_PROVIDER,
    aiDefaultModel: env.AI_DEFAULT_MODEL,
    aiDefaultApiKey: env.AI_DEFAULT_API_KEY,
    aiDefaultBaseUrl: env.AI_DEFAULT_BASE_URL,
    aiUserKeyEncryptionSecret: env.AI_USER_KEY_ENCRYPTION_SECRET,
    aiMaxPromptChars: Number(env.AI_MAX_PROMPT_CHARS) || 200000,
    aiRequestTimeoutMs: Number(env.AI_REQUEST_TIMEOUT_MS) || 60000,
  }
}

export const ProcessEnv = buildProcessEnv()
