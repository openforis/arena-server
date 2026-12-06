import { getClientIpAddress } from '../clientIpAddress'

describe('getClientIpAddress', () => {
  test('returns the remote address when no proxy is trusted', () => {
    expect(getClientIpAddress({ remoteAddress: '10.0.0.1', forwardedFor: '203.0.113.7', trustProxyHops: 0 })).toBe(
      '10.0.0.1'
    )
  })

  test('returns the forwarded address added by the trusted proxy', () => {
    expect(
      getClientIpAddress({ remoteAddress: '10.0.0.1', forwardedFor: '1.2.3.4, 203.0.113.7', trustProxyHops: 1 })
    ).toBe('203.0.113.7')
  })

  test('supports more proxies and repeated headers', () => {
    expect(
      getClientIpAddress({
        remoteAddress: '10.0.0.1',
        forwardedFor: ['203.0.113.7', '198.51.100.2'],
        trustProxyHops: 2,
      })
    ).toBe('203.0.113.7')
  })

  test('returns the farthest address when there are fewer addresses than trusted proxies', () => {
    expect(getClientIpAddress({ remoteAddress: '10.0.0.1', forwardedFor: '203.0.113.7', trustProxyHops: 3 })).toBe(
      '203.0.113.7'
    )
    expect(getClientIpAddress({ remoteAddress: '10.0.0.1', trustProxyHops: 1 })).toBe('10.0.0.1')
  })

  test('returns null when no address is known', () => {
    expect(getClientIpAddress({ remoteAddress: null, trustProxyHops: 0 })).toBeNull()
  })
})
