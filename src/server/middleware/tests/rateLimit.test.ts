import express, { Express } from 'express'
import request from 'supertest'

const createApp = (): Express => {
  process.env.RATE_LIMIT_ENABLED = 'true'
  process.env.RATE_LIMIT_REQUESTS_PER_WINDOW = '2'
  let app: Express = express()
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- ProcessEnv is read when the module is loaded
    const { RateLimitMiddleware } = require('../rateLimit')
    app = express()
    RateLimitMiddleware.init(app)
    app.post('/auth/token/refresh', (_req, res) => {
      res.json({ ok: true })
    })
    app.post('/auth/login', (_req, res) => {
      res.json({ ok: true })
    })
  })
  return app
}

describe('Rate limit', () => {
  afterEach(() => {
    delete process.env.RATE_LIMIT_ENABLED
    delete process.env.RATE_LIMIT_REQUESTS_PER_WINDOW
  })

  test('applies to the path variants that express routes to the same handler', async () => {
    const app = createApp()
    expect((await request(app).post('/auth/token/refresh')).status).toBe(200)
    expect((await request(app).post('/auth/token/refresh/')).status).toBe(200)
    expect((await request(app).post('/AUTH/TOKEN/REFRESH')).status).toBe(429)
  })

  test('each path has its own counter', async () => {
    const app = createApp()
    expect((await request(app).post('/auth/token/refresh')).status).toBe(200)
    expect((await request(app).post('/auth/token/refresh')).status).toBe(200)
    expect((await request(app).post('/auth/token/refresh')).status).toBe(429)
    expect((await request(app).post('/auth/login')).status).toBe(200)
  })
})
