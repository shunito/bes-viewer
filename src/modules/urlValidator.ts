export const SUPPORTED_BRAILLE_EXTENSIONS = ['bes', 'brf', 'brl', 'bse'] as const
export type SupportedBrailleExtension = (typeof SUPPORTED_BRAILLE_EXTENSIONS)[number]

export const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024
export const FETCH_TIMEOUT_MS = 15_000

export type RemoteUrlValidationResult =
  | { ok: true; url: URL; ext: SupportedBrailleExtension }
  | { ok: false; reason: 'invalid-url' }

/**
 * Extract and validate the supported braille file extension from a filename or URL pathname.
 */
export function getBrailleExtension(pathOrName: string): SupportedBrailleExtension | null {
  const segment = pathOrName.split('/').pop()?.split('\\').pop() ?? ''
  const dotIndex = segment.lastIndexOf('.')
  if (dotIndex <= 0 || dotIndex === segment.length - 1) {
    return null
  }
  const ext = segment.slice(dotIndex + 1).toLowerCase()
  return SUPPORTED_BRAILLE_EXTENSIONS.includes(ext as SupportedBrailleExtension)
    ? (ext as SupportedBrailleExtension)
    : null
}

function parseIpv4Octets(host: string): [number, number, number, number] | null {
  const parts = host.split('.')
  if (parts.length !== 4) {
    return null
  }
  const nums: number[] = []
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null
    }
    const n = Number(part)
    if (n < 0 || n > 255) {
      return null
    }
    nums.push(n)
  }
  return [nums[0], nums[1], nums[2], nums[3]]
}

function isPrivateOrReservedIpv4(octets: [number, number, number, number]): boolean {
  const [a, b, c] = octets
  if (a === 0) return true // 0.0.0.0/8 (unspecified / this network)
  if (a === 10) return true // 10.0.0.0/8 (RFC 1918)
  if (a === 100 && b >= 64 && b <= 127) return true // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true // 172.16.0.0/12 (RFC 1918)
  if (a === 192 && b === 0 && c === 0) return true // 192.0.0.0/24 (IETF protocol assignments)
  if (a === 192 && b === 0 && c === 2) return true // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 168) return true // 192.168.0.0/16 (RFC 1918)
  if (a === 198 && (b === 18 || b === 19)) return true // 198.18.0.0/15 (benchmarking)
  if (a === 198 && b === 51 && c === 100) return true // 198.51.100.0/24 (TEST-NET-2)
  if (a === 203 && b === 0 && c === 113) return true // 203.0.113.0/24 (TEST-NET-3)
  if (a >= 224) return true // 224.0.0.0/4 (multicast) & 240.0.0.0/4 (reserved)
  return false
}

function isPrivateOrReservedIpv6(rawHost: string): boolean {
  const normalized = rawHost.replace(/^\[|\]$/g, '').toLowerCase()
  const zoneRemoved = normalized.split('%')[0]

  if (zoneRemoved === '::' || zoneRemoved === '::1') {
    return true
  }

  // Handle IPv4-mapped IPv6 dotted form (e.g., ::ffff:127.0.0.1 or 0:0:0:0:0:ffff:192.168.1.1)
  const ipv4MappedDotted = zoneRemoved.match(/^(?:::ffff:|(?:0+:){5}ffff:)(\d{1,3}(?:\.\d{1,3}){3})$/)
  if (ipv4MappedDotted) {
    const octets = parseIpv4Octets(ipv4MappedDotted[1])
    return octets ? isPrivateOrReservedIpv4(octets) : true
  }

  // Handle IPv4-mapped IPv6 hex form (e.g., ::ffff:7f00:1 or ::ffff:c0a8:0101)
  const ipv4MappedHex = zoneRemoved.match(/^(?:::ffff:|(?:0+:){5}ffff:)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/)
  if (ipv4MappedHex) {
    const hi = parseInt(ipv4MappedHex[1], 16)
    const lo = parseInt(ipv4MappedHex[2], 16)
    return isPrivateOrReservedIpv4([(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff])
  }

  const firstHextet = zoneRemoved.split(':')[0]
  if (firstHextet && /^[0-9a-f]{1,4}$/.test(firstHextet)) {
    const val = parseInt(firstHextet, 16)
    // fc00::/7 (Unique Local Address: fc00..fdff)
    if ((val & 0xfe00) === 0xfc00) {
      return true
    }
    // fe80::/10 (Link-Local: fe80..febf)
    if ((val & 0xffc0) === 0xfe80) {
      return true
    }
    // ff00::/8 (Multicast)
    if ((val & 0xff00) === 0xff00) {
      return true
    }
  }

  // Full loopback representation 0:0:0:0:0:0:0:1 or unspecified 0:0:0:0:0:0:0:0
  if (/^(?:0+:){7}0*1?$/.test(zoneRemoved)) {
    return true
  }

  return false
}

/**
 * Determine whether a hostname refers to localhost, a local/internal domain, or a private/reserved IP.
 */
export function isPrivateOrLocalHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.+$/, '')
  if (!host) {
    return true
  }

  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true
  }

  if (host.startsWith('[') || host.includes(':')) {
    return isPrivateOrReservedIpv6(host)
  }

  const ipv4 = parseIpv4Octets(host)
  if (ipv4) {
    return isPrivateOrReservedIpv4(ipv4)
  }

  return false
}

/**
 * Validate a remote URL provided via query parameter before fetching.
 * Enforces HTTPS, forbids credentials and private/local hosts, and checks the pathname extension.
 */
export function validateRemoteBrailleUrl(rawUrl: string): RemoteUrlValidationResult {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return { ok: false, reason: 'invalid-url' }
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return { ok: false, reason: 'invalid-url' }
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'invalid-url' }
  }

  if (parsed.port !== '' && parsed.port !== '443') {
    return { ok: false, reason: 'invalid-url' }
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'invalid-url' }
  }

  if (!parsed.hostname || isPrivateOrLocalHost(parsed.hostname)) {
    return { ok: false, reason: 'invalid-url' }
  }

  const ext = getBrailleExtension(parsed.pathname)
  if (!ext) {
    return { ok: false, reason: 'invalid-url' }
  }

  return { ok: true, url: parsed, ext }
}
