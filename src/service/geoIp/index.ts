import path from 'node:path'

import maxmind, { CountryResponse, Reader } from 'maxmind'

import { Logger } from '../../log'

const logger = new Logger('GeoIpService')

// DB-IP "IP to Country Lite" (CC BY 4.0, https://db-ip.com), copied into dist/geoip by the build
const databaseFilePath = path.join(__dirname, '..', '..', 'geoip', 'dbip-country.mmdb')

let readerPromise: Promise<Reader<CountryResponse> | null> | null = null

const openReader = async (): Promise<Reader<CountryResponse> | null> => {
  try {
    return await maxmind.open<CountryResponse>(databaseFilePath)
  } catch (error) {
    logger.error(`GeoIP database not available (${databaseFilePath}): countries not resolved. ${error}`)
    return null
  }
}

const getReader = (): Promise<Reader<CountryResponse> | null> => {
  readerPromise ??= openReader()
  return readerPromise
}

/**
 * Returns the ISO 3166-1 alpha-2 code of the country of an IP address (e.g. "IT"); null if not known (private address,
 * invalid address or database not available).
 */
export const lookupCountry = async (ipAddress?: string | null): Promise<string | null> => {
  if (!ipAddress) return null
  // IPv4 addresses mapped to IPv6 (e.g. "::ffff:203.0.113.7"), as given by Express for IPv4 clients on dual-stack sockets
  const ip = ipAddress.replace(/^::ffff:/i, '')
  if (!maxmind.validate(ip)) return null
  const reader = await getReader()
  return reader?.get(ip)?.country?.iso_code ?? null
}
