import { lookupCountry } from '../index'

// the data changes every month (and anycast addresses can be placed in any country): only the format is checked
const countryCodeRegExp = /^[A-Z]{2}$/

describe('GeoIP country lookup', () => {
  test('country of public IPv4 and IPv6 addresses', async () => {
    // Google public DNS
    await expect(lookupCountry('8.8.8.8')).resolves.toMatch(countryCodeRegExp)
    await expect(lookupCountry('2001:4860:4860::8888')).resolves.toMatch(countryCodeRegExp)
  })

  test('IPv4 address mapped to IPv6', async () => {
    await expect(lookupCountry('::ffff:8.8.8.8')).resolves.toBe(await lookupCountry('8.8.8.8'))
  })

  test('no country for private, loopback, invalid or missing addresses', async () => {
    const ipAddresses = ['127.0.0.1', '::1', '192.168.1.10', '10.0.0.1', 'not-an-ip', '', null, undefined]
    const countries = await Promise.all(ipAddresses.map((ipAddress) => lookupCountry(ipAddress)))
    expect(countries).toEqual(ipAddresses.map(() => null))
  })
})
