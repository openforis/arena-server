import * as crypto from 'node:crypto'
import { CookieOptions, Express, Request, Response } from 'express'

import {
  ServiceRegistry,
  ServiceType,
  ArenaUser,
  ArenaUserService,
  Users,
  UUIDs,
  ArenaUuid,
} from '@openforis/arena-core'

import { Logger } from '../../log'
import { AuthProviderWithSecret, ExternalIdentity } from '../../model'
import { NodeEnv, ProcessEnv } from '../../processEnv'
import type { ExpressInitializer } from '../../server/expressInitializer'
import { createLoginRateLimiters } from '../../server/middleware/loginRateLimit'
import { AuthProviderService, User2FAService, ServerServiceType } from '../../service'
import {
  ExternalLoginErrorKeys,
  ExternalLoginFlow,
  ExternalLoginMode,
  ExternalLoginResolution,
  ExternalLoginTokens,
  ExternalLoginUserResolver,
  getAdapter,
  MobileLoginCode,
  randomFlowChecks,
} from '../../service/externalLogin'
import { Requests } from '../../utils'
import { ApiEndpoint } from '../endpoint'
import { ApiAuthMiddleware } from '../middleware'
import { createSessionTokens, sendUser } from './login'

const logger = new Logger('ExternalLoginAPI')

const cookiePath = '/auth/oidc'
const flowCookieName = 'externalLoginFlow'
const pendingTwoFactorCookieName = 'externalLoginPending2FA'
const ticketCookieName = 'externalLoginTicket'
const testResultCookieName = 'externalLoginTestResult'

const paths = {
  loginSuccess: '/app/home/',
  login: '/guest/login/',
  invitation: (invitationUuid: ArenaUuid) => `/guest/resetPassword/${invitationUuid}/`,
}

// fixed (never taken from the request), to avoid open redirects; registered by Arena Mobile as its URL scheme
const mobileRedirectUri = 'org.openforis.arena-mobile://external-login'
// PKCE S256 challenge: base64url of a SHA-256 hash
const codeChallengeRegExp = /^[\w-]{43}$/

// only relative app paths, to avoid open redirects
const returnToRegExp = /^\/app\/[\w/-]{0,200}$/

const getAuthProviderService = (): AuthProviderService =>
  ServiceRegistry.getInstance().getService(ServerServiceType.authProvider) as AuthProviderService

const getUser2FAService = (): User2FAService =>
  ServiceRegistry.getInstance().getService(ServerServiceType.user2FA) as User2FAService

const getUserService = (): ArenaUserService =>
  ServiceRegistry.getInstance().getService(ServiceType.user) as ArenaUserService

const cookieOptions = (maxAge: number): CookieOptions => ({
  httpOnly: true,
  secure: ProcessEnv.nodeEnv === NodeEnv.production || ProcessEnv.useHttps,
  // lax: the callback is a cross-site top-level navigation coming from the provider
  sameSite: 'lax',
  path: cookiePath,
  maxAge,
})

const getBaseUrl = (req: Request): string =>
  ProcessEnv.arenaPublicUrl || `${Requests.isHttps(req) ? 'https' : 'http'}://${req.get('host')}`

const withQuery = (path: string, query: Record<string, string>): string => `${path}?${new URLSearchParams(query)}`

// disabled providers can still be tested by system admins
const getUsableProvider = async (
  providerId: string,
  mode?: ExternalLoginMode
): Promise<AuthProviderWithSecret | null> => {
  const provider = await getAuthProviderService().getWithSecret(providerId)
  if (!provider?.clientSecret) return null
  return provider.enabled || mode === ExternalLoginMode.test ? provider : null
}

const getErrorRedirect = (flow: Partial<ExternalLoginFlow> | null, errorKey: string): string => {
  const query = { externalLoginError: errorKey }
  if (flow?.mobileCodeChallenge) return withQuery(mobileRedirectUri, query)
  if (flow?.returnTo) return withQuery(flow.returnTo, query)
  if (flow?.invitationUuid) return withQuery(paths.invitation(flow.invitationUuid), query)
  return withQuery(paths.login, query)
}

// ===== start

const getStartMode = (
  req: Request,
  providerId: string
): { mode: ExternalLoginMode; userUuid?: ArenaUuid; invitationUuid?: ArenaUuid } | null => {
  const { mode, invitation } = Requests.getParams(req)
  if (mode === ExternalLoginMode.link || mode === ExternalLoginMode.test) {
    // the ticket is in a cookie set in the browser of the user who requested it
    const verified = ExternalLoginTokens.verifyTicket(req.cookies?.[ticketCookieName])
    if (verified?.providerId !== providerId || verified.mode !== mode) return null
    return { mode: verified.mode, userUuid: verified.userUuid }
  }
  if (invitation) {
    return typeof invitation === 'string' && UUIDs.isUuid(invitation)
      ? { mode: ExternalLoginMode.invitation, invitationUuid: invitation }
      : null
  }
  return { mode: ExternalLoginMode.login }
}

const getReturnTo = (req: Request, mode: ExternalLoginMode): string | undefined => {
  const { returnTo } = Requests.getParams(req)
  const isUserFlow = mode === ExternalLoginMode.link || mode === ExternalLoginMode.test
  return isUserFlow && typeof returnTo === 'string' && returnToRegExp.test(returnTo) ? returnTo : undefined
}

const getMobileCodeChallenge = (req: Request, mode?: ExternalLoginMode): string | undefined => {
  const { mobileCodeChallenge } = Requests.getParams(req)
  return mode === ExternalLoginMode.login &&
    typeof mobileCodeChallenge === 'string' &&
    codeChallengeRegExp.test(mobileCodeChallenge)
    ? mobileCodeChallenge
    : undefined
}

const handleStart = async (req: Request, res: Response): Promise<void> => {
  const { providerId } = req.params as { providerId: string }
  const startMode = getStartMode(req, providerId)
  // a ticket is used only once
  res.clearCookie(ticketCookieName, { path: cookiePath })
  const mobileCodeChallenge = getMobileCodeChallenge(req, startMode?.mode)
  const provider = startMode ? await getUsableProvider(providerId, startMode.mode) : null
  if (!provider || !startMode) {
    res.redirect(getErrorRedirect({ mobileCodeChallenge }, ExternalLoginErrorKeys.providerNotAvailable))
    return
  }
  const { name } = Requests.getParams(req)
  const flow: ExternalLoginFlow = {
    ...randomFlowChecks(),
    ...startMode,
    providerId,
    redirectUri: getAuthProviderService().getRedirectUri(providerId, getBaseUrl(req)),
    returnTo: getReturnTo(req, startMode.mode),
    name: typeof name === 'string' ? name.trim().substring(0, 100) || undefined : undefined,
    mobileCodeChallenge,
  }
  try {
    const url = await getAdapter(provider).buildAuthorizationUrl({
      provider,
      redirectUri: flow.redirectUri,
      checks: flow,
    })
    res.cookie(
      flowCookieName,
      ExternalLoginTokens.signFlow(flow),
      cookieOptions(ExternalLoginTokens.maxAgeMsByKind.flow)
    )
    res.redirect(url.href)
  } catch (error: any) {
    logger.error(`external login start failed for provider "${providerId}": ${error.message}`)
    res.redirect(getErrorRedirect(flow, ExternalLoginErrorKeys.providerNotAvailable))
  }
}

// ===== callback

const resolveUser = (
  flow: ExternalLoginFlow,
  provider: AuthProviderWithSecret,
  identity: ExternalIdentity
): Promise<ExternalLoginResolution> => {
  if (flow.mode === ExternalLoginMode.invitation) {
    return ExternalLoginUserResolver.resolveInvitation({
      provider,
      identity,
      invitationUuid: flow.invitationUuid!,
      name: flow.name,
    })
  }
  if (flow.mode === ExternalLoginMode.link) {
    return ExternalLoginUserResolver.resolveLink({ provider, identity, userUuid: flow.userUuid! })
  }
  return ExternalLoginUserResolver.resolveLogin({ provider, identity, dryRun: flow.mode === ExternalLoginMode.test })
}

const completeTestFlow = async (
  res: Response,
  flow: ExternalLoginFlow,
  identity: ExternalIdentity,
  resolution: ExternalLoginResolution
): Promise<void> => {
  const matchingUser = 'userUuid' in resolution ? await getUserService().get({ userUuid: resolution.userUuid }) : null
  const result = {
    providerId: flow.providerId,
    identity,
    // alreadyLinked: the identity is linked; otherwise it would be linked by email at the first sign-in
    resolution: 'errorKey' in resolution ? { errorKey: resolution.errorKey } : { alreadyLinked: !resolution.linked },
    matchingUser: matchingUser
      ? { uuid: matchingUser.uuid, name: matchingUser.name, email: matchingUser.email, status: matchingUser.status }
      : null,
  }
  res.cookie(
    testResultCookieName,
    ExternalLoginTokens.signTestResult(result),
    cookieOptions(ExternalLoginTokens.maxAgeMsByKind.testResult)
  )
  res.redirect(withQuery(flow.returnTo ?? '/app/home/', { externalLoginTest: flow.providerId }))
}

const isTwoFactorRequired = async (provider: AuthProviderWithSecret, userUuid: ArenaUuid): Promise<boolean> =>
  provider.requireArena2FA && getUser2FAService().hasEnabledDevices({ userUuid })

const completeLogin = async (
  req: Request,
  res: Response,
  flow: ExternalLoginFlow,
  provider: AuthProviderWithSecret,
  userUuid: ArenaUuid
): Promise<void> => {
  if (flow.mobileCodeChallenge) {
    // the app gets the session tokens (and is asked for the 2FA code, if required) when exchanging the code
    const code = ExternalLoginTokens.signMobileLoginCode({
      userUuid,
      providerId: provider.id,
      codeChallenge: flow.mobileCodeChallenge,
    })
    res.redirect(withQuery(mobileRedirectUri, { code }))
    return
  }
  if (await isTwoFactorRequired(provider, userUuid)) {
    const pending = ExternalLoginTokens.signPendingTwoFactor({ userUuid, providerId: provider.id })
    res.cookie(pendingTwoFactorCookieName, pending, cookieOptions(ExternalLoginTokens.maxAgeMsByKind.pendingTwoFactor))
    res.redirect(withQuery(paths.login, { externalLoginStep: '2fa', provider: provider.id }))
    return
  }
  await createSessionTokens({ req, res, userUuid, authProvider: provider.id })
  res.redirect(paths.loginSuccess)
}

const handleCallbackWithFlow = async (req: Request, res: Response, flow: ExternalLoginFlow): Promise<void> => {
  const provider = await getUsableProvider(flow.providerId, flow.mode)
  if (!provider) {
    res.redirect(getErrorRedirect(flow, ExternalLoginErrorKeys.providerNotAvailable))
    return
  }
  let identity: ExternalIdentity
  try {
    const currentUrl = new URL(req.originalUrl, flow.redirectUri)
    identity = await getAdapter(provider).handleCallback({ provider, currentUrl, checks: flow })
  } catch (error: any) {
    logger.error(`external login callback failed for provider "${provider.id}": ${error.message}`)
    res.redirect(getErrorRedirect(flow, ExternalLoginErrorKeys.providerError))
    return
  }
  const resolution = await resolveUser(flow, provider, identity)
  if (flow.mode === ExternalLoginMode.test) {
    await completeTestFlow(res, flow, identity, resolution)
  } else if ('errorKey' in resolution) {
    logger.info(`external login refused (provider "${provider.id}"): ${resolution.errorKey}`)
    res.redirect(getErrorRedirect(flow, resolution.errorKey))
  } else if (flow.mode === ExternalLoginMode.link) {
    res.redirect(withQuery(flow.returnTo ?? '/app/home/', { externalLoginLinked: provider.id }))
  } else {
    await completeLogin(req, res, flow, provider, resolution.userUuid)
  }
}

const handleCallback = async (req: Request, res: Response): Promise<void> => {
  const { providerId } = req.params as { providerId: string }
  const flow = ExternalLoginTokens.verifyFlow(req.cookies?.[flowCookieName])
  res.clearCookie(flowCookieName, { path: cookiePath })
  if (flow?.providerId !== providerId) {
    res.redirect(getErrorRedirect(flow, ExternalLoginErrorKeys.flowInvalid))
    return
  }
  await handleCallbackWithFlow(req, res, flow)
}

// ===== 2FA, tickets, test result

const handleTwoFactor = async (req: Request, res: Response): Promise<void> => {
  const pending = ExternalLoginTokens.verifyPendingTwoFactor(req.cookies?.[pendingTwoFactorCookieName])
  if (!pending) {
    res.status(401).json({ message: ExternalLoginErrorKeys.flowInvalid })
    return
  }
  const { twoFactorToken } = Requests.getParams(req)
  const { userUuid } = pending
  const valid = Boolean(twoFactorToken) && (await getUser2FAService().verifyLogin({ userUuid, token: twoFactorToken }))
  if (!valid) {
    res.status(401).json({ message: ExternalLoginErrorKeys.invalidTwoFactorCode })
    return
  }
  res.clearCookie(pendingTwoFactorCookieName, { path: cookiePath })
  const user = (await getUserService().get({ userUuid })) as ArenaUser
  const authToken = await createSessionTokens({ req, res, userUuid, authProvider: pending.providerId })
  await sendUser({ req, res, user, authToken })
}

const toCodeChallenge = (codeVerifier: string): string =>
  crypto.createHash('sha256').update(codeVerifier).digest('base64url')

const isCodeVerifierValid = (mobileCode: MobileLoginCode, codeVerifier: unknown): boolean => {
  if (typeof codeVerifier !== 'string') return false
  const expected = Buffer.from(mobileCode.codeChallenge)
  const actual = Buffer.from(toCodeChallenge(codeVerifier))
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual)
}

// Arena Mobile: exchanges the code received on the app redirect URI for the session tokens (same response as /auth/login)
const handleMobileToken = async (req: Request, res: Response): Promise<void> => {
  const { code, codeVerifier, twoFactorToken } = Requests.getParams(req)
  const mobileCode = ExternalLoginTokens.verifyMobileLoginCode(code)
  if (!mobileCode || !isCodeVerifierValid(mobileCode, codeVerifier)) {
    res.status(401).json({ message: ExternalLoginErrorKeys.flowInvalid })
    return
  }
  const provider = await getUsableProvider(mobileCode.providerId)
  if (!provider) {
    res.status(401).json({ message: ExternalLoginErrorKeys.providerNotAvailable })
    return
  }
  const { userUuid } = mobileCode
  if (await isTwoFactorRequired(provider, userUuid)) {
    if (!twoFactorToken) {
      // shown by the app, so that it is clear that the code is the one of the Arena account
      const user = (await getUserService().get({ userUuid })) as ArenaUser
      res.json({ twoFactorRequired: true, email: user.email })
      return
    }
    if (!(await getUser2FAService().verifyLogin({ userUuid, token: twoFactorToken }))) {
      res.status(401).json({ message: ExternalLoginErrorKeys.invalidTwoFactorCode })
      return
    }
  }
  const user = (await getUserService().get({ userUuid })) as ArenaUser
  const authToken = await createSessionTokens({ req, res, userUuid, authProvider: provider.id })
  await sendUser({ req, res, user, authToken })
}

const handleTicket = (req: Request, res: Response): void => {
  const { providerId } = req.params as { providerId: string }
  const { mode } = Requests.getParams(req)
  const user = Requests.getUser(req)
  const isTest = mode === ExternalLoginMode.test
  if (isTest && !Users.isSystemAdmin(user)) {
    res.status(403).json({ message: 'appErrors.userNotAuthorized' })
    return
  }
  const ticketMode = isTest ? ExternalLoginMode.test : ExternalLoginMode.link
  const ticket = ExternalLoginTokens.signTicket({ userUuid: user.uuid, providerId, mode: ticketMode })
  res.cookie(ticketCookieName, ticket, cookieOptions(ExternalLoginTokens.maxAgeMsByKind.ticket))
  // the flow is then started with the mode as query param
  res.json({ mode: ticketMode })
}

const handleTestResult = (req: Request, res: Response): void => {
  const result = ExternalLoginTokens.verifyTestResult(req.cookies?.[testResultCookieName])
  res.clearCookie(testResultCookieName, { path: cookiePath })
  if (result) {
    res.json(result)
  } else {
    res.status(404).json({ message: ExternalLoginErrorKeys.flowInvalid })
  }
}

const handleProviders = async (_req: Request, res: Response): Promise<void> => {
  res.json(await getAuthProviderService().getForLogin())
}

const handleProviderIcon = async (req: Request, res: Response): Promise<void> => {
  const { providerId } = req.params as { providerId: string }
  const provider = await getAuthProviderService().get(providerId)
  const icon = provider?.enabled ? await getAuthProviderService().getIcon(providerId) : null
  if (!icon) {
    res.status(404).end()
    return
  }
  res.set('Content-Type', icon.mime)
  // uploaded SVGs are sanitized on upload; the policy is an extra guard when the icon is opened directly
  res.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
  res.set('Cache-Control', 'public, max-age=300')
  res.send(icon.file)
}

const asyncHandler =
  (handler: (req: Request, res: Response) => Promise<void> | void) =>
  async (req: Request, res: Response, next: (error?: unknown) => void): Promise<void> => {
    try {
      await handler(req, res)
    } catch (error) {
      next(error)
    }
  }

export const ExternalLoginApi: ExpressInitializer = {
  init: (express: Express): void => {
    const loginRateLimiters = ProcessEnv.loginRateLimitEnabled ? createLoginRateLimiters() : []
    express.get(ApiEndpoint.auth.externalLoginProviders(), asyncHandler(handleProviders))
    express.get(ApiEndpoint.auth.externalLoginProviderIcon(':providerId'), asyncHandler(handleProviderIcon))
    // fixed paths first: they would otherwise match the provider id parameter
    express.post(ApiEndpoint.auth.externalLoginTwoFactor(), ...loginRateLimiters, asyncHandler(handleTwoFactor))
    express.post(ApiEndpoint.auth.externalLoginMobileToken(), ...loginRateLimiters, asyncHandler(handleMobileToken))
    express.get(
      ApiEndpoint.auth.externalLoginTestResult(),
      ApiAuthMiddleware.requireAdminPermission,
      asyncHandler(handleTestResult)
    )
    express.get(ApiEndpoint.auth.externalLoginStart(':providerId'), asyncHandler(handleStart))
    express.get(ApiEndpoint.auth.externalLoginCallback(':providerId'), asyncHandler(handleCallback))
    express.post(ApiEndpoint.auth.externalLoginTicket(':providerId'), asyncHandler(handleTicket))
  },
}
