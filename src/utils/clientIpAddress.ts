/**
 * Returns the IP address of a client, as Express does for req.ip with "trust proxy" set to a number of hops:
 * the address `trustProxyHops` positions from the right in [...X-Forwarded-For, remote address].
 * Used where Express does not compute it (e.g. WebSocket handshakes).
 */
export const getClientIpAddress = ({
  remoteAddress,
  forwardedFor,
  trustProxyHops,
}: {
  remoteAddress?: string | null
  forwardedFor?: string | string[] | null
  trustProxyHops: number
}): string | null => {
  const forwardedForValue = Array.isArray(forwardedFor) ? forwardedFor.join(',') : (forwardedFor ?? '')
  const forwardedAddresses = forwardedForValue
    .split(',')
    .map((address) => address.trim())
    .filter(Boolean)
  // the nearest address first: the remote one, then the forwarded ones from right to left
  const addresses = [remoteAddress ?? '', ...forwardedAddresses.toReversed()]
  const index = Math.min(Math.max(trustProxyHops, 0), addresses.length - 1)
  return addresses[index] || null
}
