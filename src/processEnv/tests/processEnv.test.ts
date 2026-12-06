import { buildProcessEnv } from '../index'

describe('ProcessEnv log S3 settings', () => {
  test('enables log shipping when LOG_S3_ENABLED is true and file storage S3 vars are configured', () => {
    const env = {
      ...process.env,
      LOG_S3_ENABLED: 'true',
      FILE_STORAGE_AWS_ACCESS_KEY: 'key',
      FILE_STORAGE_AWS_SECRET_ACCESS_KEY: 'secret',
      FILE_STORAGE_AWS_S3_BUCKET_NAME: 'logs-bucket',
      FILE_STORAGE_AWS_S3_BUCKET_REGION: 'eu-central-1',
    }

    const ProcessEnv = buildProcessEnv(env)

    expect(ProcessEnv.fileStorageAwsEnabled).toBe(true)
    expect(ProcessEnv.logS3Enabled).toBe(true)
  })

  test('keeps log shipping disabled when file storage S3 vars are missing, even if LOG_S3_ENABLED is true', () => {
    const env = { ...process.env }
    env.LOG_S3_ENABLED = 'true'
    delete env.FILE_STORAGE_AWS_ACCESS_KEY
    delete env.FILE_STORAGE_AWS_SECRET_ACCESS_KEY
    delete env.FILE_STORAGE_AWS_S3_BUCKET_NAME
    delete env.FILE_STORAGE_AWS_S3_BUCKET_REGION

    const ProcessEnv = buildProcessEnv(env)

    expect(ProcessEnv.fileStorageAwsEnabled).toBe(false)
    expect(ProcessEnv.logS3Enabled).toBe(false)
  })

  test('keeps log shipping disabled when LOG_S3_ENABLED is not true, even if file storage S3 vars are configured', () => {
    const env = { ...process.env }
    env.FILE_STORAGE_AWS_ACCESS_KEY = 'key'
    env.FILE_STORAGE_AWS_SECRET_ACCESS_KEY = 'secret'
    env.FILE_STORAGE_AWS_S3_BUCKET_NAME = 'logs-bucket'
    env.FILE_STORAGE_AWS_S3_BUCKET_REGION = 'eu-central-1'
    delete env.LOG_S3_ENABLED

    const ProcessEnv = buildProcessEnv(env)

    expect(ProcessEnv.fileStorageAwsEnabled).toBe(true)
    expect(ProcessEnv.logS3Enabled).toBe(false)
  })
})

describe('ProcessEnv DATABASE_URL parsing', () => {
  test('parses postgresql scheme and url-encoded credentials', () => {
    const env = {
      ...process.env,
      DATABASE_URL: 'postgresql://user%40name:p%40ss%3Aword@localhost:5433/arena',
      PGUSER: 'fallback-user',
      PGPASSWORD: 'fallback-password',
      PGHOST: 'fallback-host',
      PGPORT: '5432',
      PGDATABASE: 'fallback-db',
    }

    const ProcessEnv = buildProcessEnv(env)

    expect(ProcessEnv.pgUser).toBe('user@name')
    expect(ProcessEnv.pgPassword).toBe('p@ss:word')
    expect(ProcessEnv.pgHost).toBe('localhost')
    expect(ProcessEnv.pgPort).toBe(5433)
    expect(ProcessEnv.pgDatabase).toBe('arena')
  })

  test('parses ipv6 host and non-word database name', () => {
    const env = {
      ...process.env,
      DATABASE_URL: 'postgres://db_user:db_pass@[2001:db8::1]:5444/my-db_01',
    }

    const ProcessEnv = buildProcessEnv(env)

    expect(ProcessEnv.pgUser).toBe('db_user')
    expect(ProcessEnv.pgPassword).toBe('db_pass')
    expect(ProcessEnv.pgHost).toBe('2001:db8::1')
    expect(ProcessEnv.pgPort).toBe(5444)
    expect(ProcessEnv.pgDatabase).toBe('my-db_01')
  })

  test('falls back to PG* vars when DATABASE_URL cannot be parsed', () => {
    const env = {
      ...process.env,
      DATABASE_URL: 'not a valid url',
      PGUSER: 'fallback-user',
      PGPASSWORD: 'fallback-password',
      PGHOST: 'fallback-host',
      PGPORT: '6000',
      PGDATABASE: 'fallback-db',
    }

    const ProcessEnv = buildProcessEnv(env)

    expect(ProcessEnv.pgUser).toBe('fallback-user')
    expect(ProcessEnv.pgPassword).toBe('fallback-password')
    expect(ProcessEnv.pgHost).toBe('fallback-host')
    expect(ProcessEnv.pgPort).toBe(6000)
    expect(ProcessEnv.pgDatabase).toBe('fallback-db')
  })
})

describe('ProcessEnv secrets', () => {
  const secretNames = ['USER_AUTH_TOKEN_SECRET', 'USER_2FA_SECRET']
  const nodeEnvsRequiringSecrets = ['production', 'staging', undefined]

  describe.each(nodeEnvsRequiringSecrets)('with NODE_ENV=%s', (nodeEnv) => {
    test.each(secretNames)('throws when %s is missing', (secretName) => {
      const env: NodeJS.ProcessEnv = { USER_AUTH_TOKEN_SECRET: 'a', USER_2FA_SECRET: 'b', NODE_ENV: nodeEnv }
      delete env[secretName]

      expect(() => buildProcessEnv(env)).toThrow(
        `${secretName} environment variable is required unless NODE_ENV is development or test`
      )
    })

    test('uses the configured secrets', () => {
      const ProcessEnv = buildProcessEnv({ USER_AUTH_TOKEN_SECRET: 'a', USER_2FA_SECRET: 'b', NODE_ENV: nodeEnv })

      expect(ProcessEnv.userAuthTokenSecret).toBe('a')
      expect(ProcessEnv.user2FASecret).toBe('b')
    })
  })

  test.each(['development', 'test'])('falls back to dev secrets with NODE_ENV=%s', (nodeEnv) => {
    const ProcessEnv = buildProcessEnv({ NODE_ENV: nodeEnv })

    expect(ProcessEnv.userAuthTokenSecret).toBe('user-auth-token-secret')
    expect(ProcessEnv.user2FASecret).toBe('user-2fa-secret')
  })
})

describe('ProcessEnv login rate limit', () => {
  const withoutLoginRateLimitVars = (): NodeJS.ProcessEnv =>
    Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('RATE_LIMIT_LOGIN_')))

  test('is enabled by default', () => {
    const ProcessEnv = buildProcessEnv(withoutLoginRateLimitVars())

    expect(ProcessEnv.loginRateLimitEnabled).toBe(true)
    expect(ProcessEnv.loginRateLimitMaxFailedAttemptsPerAccount).toBe(10)
  })

  test('reads the RATE_LIMIT_LOGIN_* vars', () => {
    const ProcessEnv = buildProcessEnv({
      ...withoutLoginRateLimitVars(),
      RATE_LIMIT_LOGIN_ENABLED: 'false',
      RATE_LIMIT_LOGIN_WINDOW_MS: '1000',
      RATE_LIMIT_LOGIN_MAX_FAILED_ATTEMPTS_PER_IP: '7',
      RATE_LIMIT_LOGIN_MAX_FAILED_ATTEMPTS_PER_ACCOUNT: '3',
    })

    expect(ProcessEnv.loginRateLimitEnabled).toBe(false)
    expect(ProcessEnv.loginRateLimitWindowMs).toBe(1000)
    expect(ProcessEnv.loginRateLimitMaxFailedAttemptsPerIp).toBe(7)
    expect(ProcessEnv.loginRateLimitMaxFailedAttemptsPerAccount).toBe(3)
  })
})

describe('ProcessEnv DB pool size', () => {
  test('defaults to 30 connections', () => {
    const env = { ...process.env }
    delete env.PG_POOL_MAX

    expect(buildProcessEnv(env).pgPoolMax).toBe(30)
  })

  test('reads PG_POOL_MAX', () => {
    expect(buildProcessEnv({ ...process.env, PG_POOL_MAX: '5' }).pgPoolMax).toBe(5)
  })

  test.each(['0', '-1', 'abc'])('ignores the invalid value %s', (value) => {
    expect(buildProcessEnv({ ...process.env, PG_POOL_MAX: value }).pgPoolMax).toBe(30)
  })
})
