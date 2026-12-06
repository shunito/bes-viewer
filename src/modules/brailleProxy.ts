import {
  FETCH_TIMEOUT_MS,
  MAX_FILE_SIZE_BYTES,
  validateRemoteBrailleUrl,
  type SupportedBrailleExtension
} from './urlValidator'

export const MAX_REDIRECTS = 3

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])

export interface BrailleProxyOptions {
  fetchImpl?: typeof fetch
  resolveHostCheck?: (hostname: string) => Promise<boolean>
  timeoutMs?: number
  maxBytes?: number
}

function jsonError(status: number, error: string, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      ...extraHeaders
    }
  })
}

async function cancelBodyQuietly(response: Response): Promise<void> {
  try {
    await response.body?.cancel()
  } catch {
    // Ignore cancellation errors on upstream cleanup
  }
}

async function readUpstreamWithLimit(
  response: Response,
  maxBytes: number
): Promise<{ ok: true; data: Uint8Array<ArrayBuffer> } | { ok: false }> {
  if (!response.body) {
    const buf = await response.arrayBuffer()
    if (buf.byteLength > maxBytes) {
      return { ok: false }
    }
    return { ok: true, data: new Uint8Array(buf) }
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }
      if (!value || value.byteLength === 0) {
        continue
      }
      totalBytes += value.byteLength
      if (totalBytes > maxBytes) {
        await reader.cancel()
        return { ok: false }
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const merged = new Uint8Array(new ArrayBuffer(totalBytes))
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.byteLength
  }
  return { ok: true, data: merged }
}

/**
 * Shared proxy handler for fetching CORS-restricted public braille files safely.
 * Runs in both Cloudflare Pages Functions and Vite dev middleware.
 */
export async function handleBrailleProxyRequest(
  request: Request,
  options: BrailleProxyOptions = {}
): Promise<Response> {
  if (request.method !== 'GET') {
    return jsonError(405, 'method-not-allowed', { Allow: 'GET' })
  }

  const secFetchSite = request.headers.get('sec-fetch-site')?.toLowerCase()
  if (secFetchSite === 'cross-site') {
    return jsonError(403, 'forbidden')
  }

  const requestUrl = new URL(request.url)
  const origin = request.headers.get('origin')
  if (origin && origin !== requestUrl.origin) {
    return jsonError(403, 'forbidden')
  }

  const rawTargetUrl = requestUrl.searchParams.get('url') ?? ''
  const initialValidation = validateRemoteBrailleUrl(rawTargetUrl)
  if (!initialValidation.ok) {
    return jsonError(400, 'invalid-url')
  }

  const fetchImpl = options.fetchImpl ?? fetch
  const timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS
  const maxBytes = options.maxBytes ?? MAX_FILE_SIZE_BYTES

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs)

  let currentUrl: URL = initialValidation.url
  let currentExt: SupportedBrailleExtension = initialValidation.ext

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (options.resolveHostCheck) {
        const hostAllowed = await options.resolveHostCheck(currentUrl.hostname)
        if (!hostAllowed) {
          return jsonError(400, 'invalid-url')
        }
      }

      const upstream = await fetchImpl(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          Accept: '*/*',
          'User-Agent': 'UniBraille-Viewer/0.2'
        }
      })

      if (REDIRECT_STATUSES.has(upstream.status)) {
        const location = upstream.headers.get('location')
        await cancelBodyQuietly(upstream)
        if (hop === MAX_REDIRECTS || !location) {
          return jsonError(502, 'upstream-error')
        }

        let resolvedTarget: string
        try {
          resolvedTarget = new URL(location, currentUrl).toString()
        } catch {
          return jsonError(400, 'invalid-url')
        }

        const redirectValidation = validateRemoteBrailleUrl(resolvedTarget)
        if (!redirectValidation.ok) {
          return jsonError(400, 'invalid-url')
        }

        currentUrl = redirectValidation.url
        currentExt = redirectValidation.ext
        continue
      }

      if (!upstream.ok) {
        await cancelBodyQuietly(upstream)
        return jsonError(502, 'upstream-error')
      }

      const contentType = (upstream.headers.get('content-type') || '').toLowerCase()
      if (contentType.includes('text/html') || contentType.includes('application/xhtml+xml')) {
        await cancelBodyQuietly(upstream)
        return jsonError(502, 'upstream-error')
      }

      const contentLengthHeader = upstream.headers.get('content-length')
      if (contentLengthHeader) {
        const declaredLength = Number(contentLengthHeader)
        if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
          await cancelBodyQuietly(upstream)
          return jsonError(413, 'file-too-large')
        }
      }

      const bodyResult = await readUpstreamWithLimit(upstream, maxBytes)
      if (!bodyResult.ok) {
        return jsonError(413, 'file-too-large')
      }

      return new Response(bodyResult.data, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Content-Type-Options': 'nosniff',
          'Content-Disposition': 'attachment',
          'Cache-Control': 'no-store',
          'X-Braille-Ext': currentExt
        }
      })
    }

    return jsonError(502, 'upstream-error')
  } catch (err: unknown) {
    if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) {
      return jsonError(504, 'timeout')
    }
    return jsonError(502, 'upstream-error')
  } finally {
    clearTimeout(timeoutId)
  }
}
