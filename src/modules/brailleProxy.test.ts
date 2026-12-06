import { describe, it, expect, vi } from 'vitest'
import { handleBrailleProxyRequest, MAX_REDIRECTS } from './brailleProxy'

const BASE_API = 'https://unibraille.example/api/fetch-braille'

function makeRequest(query: string, init: RequestInit = {}): Request {
  return new Request(`${BASE_API}${query}`, init)
}

describe('brailleProxy', () => {
  it('GET 以外のメソッドは 405 (Allow: GET) を返すこと', async () => {
    const res = await handleBrailleProxyRequest(
      makeRequest('?url=https://example.com/a.bse', { method: 'POST' })
    )
    expect(res.status).toBe(405)
    expect(res.headers.get('allow')).toBe('GET')
    expect(await res.json()).toEqual({ error: 'method-not-allowed' })
  })

  it('Sec-Fetch-Site: cross-site や異なる Origin は 403 で拒否すること', async () => {
    const crossSiteRes = await handleBrailleProxyRequest(
      makeRequest('?url=https://example.com/a.bse', {
        headers: { 'Sec-Fetch-Site': 'cross-site' }
      })
    )
    expect(crossSiteRes.status).toBe(403)
    expect(await crossSiteRes.json()).toEqual({ error: 'forbidden' })

    const mismatchOriginRes = await handleBrailleProxyRequest(
      makeRequest('?url=https://example.com/a.bse', {
        headers: { Origin: 'https://evil.example' }
      })
    )
    expect(mismatchOriginRes.status).toBe(403)
    expect(await mismatchOriginRes.json()).toEqual({ error: 'forbidden' })
  })

  it('url 欠落・HTTP・プライベート IP・非対応拡張子は fetch を呼ばず 400 を返すこと', async () => {
    const fetchMock = vi.fn()
    const invalidQueries = [
      '',
      '?url=http://example.com/a.bse',
      '?url=https://127.0.0.1/a.bse',
      '?url=https://169.254.169.254/latest.bes',
      '?url=https://example.com/index.html'
    ]

    for (const q of invalidQueries) {
      const res = await handleBrailleProxyRequest(makeRequest(q), { fetchImpl: fetchMock })
      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: 'invalid-url' })
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('正常取得時は安全なレスポンスヘッダ・X-Braille-Ext・バイナリ本文を返すこと', async () => {
    const payload = new Uint8Array([0x23, 0x42, 0x4a])
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(payload, {
        status: 200,
        headers: { 'Content-Type': 'text/plain', 'Content-Length': String(payload.byteLength) }
      })
    )

    const res = await handleBrailleProxyRequest(
      makeRequest('?url=https://www.mhlw.go.jp/tenji/bse/file01-01.BSE'),
      { fetchImpl: fetchMock }
    )

    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/octet-stream')
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('content-disposition')).toBe('attachment')
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('x-braille-ext')).toBe('bse')
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(payload)
  })

  it('安全な HTTPS リダイレクト（.bse -> .brf）に追従し X-Braille-Ext を更新すること', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { Location: 'https://cdn.example.org/files/book.brf' }
        })
      )
      .mockResolvedValueOnce(new Response('abcde', { status: 200 }))

    const res = await handleBrailleProxyRequest(
      makeRequest('?url=https://example.com/redirect.bse'),
      { fetchImpl: fetchMock }
    )

    expect(res.status).toBe(200)
    expect(res.headers.get('x-braille-ext')).toBe('brf')
    expect(await res.text()).toBe('abcde')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('危険なリダイレクト（http / 127.0.0.1 / 169.254.169.254 / .html）を 400 で遮断すること', async () => {
    const unsafeLocations = [
      'http://example.com/a.brf',
      'https://127.0.0.1/a.brf',
      'https://169.254.169.254/a.bes',
      'https://example.com/login.html'
    ]

    for (const loc of unsafeLocations) {
      const fetchMock = vi.fn().mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { Location: loc }
        })
      )

      const res = await handleBrailleProxyRequest(
        makeRequest('?url=https://example.com/redirect.bse'),
        { fetchImpl: fetchMock }
      )

      expect(res.status).toBe(400)
      expect(await res.json()).toEqual({ error: 'invalid-url' })
      expect(fetchMock).toHaveBeenCalledTimes(1)
    }
  })

  it('リダイレクト回数が上限を超えた場合は 502 を返すこと', async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(null, {
          status: 302,
          headers: { Location: 'https://example.com/loop.bse' }
        })
      )
    )

    const res = await handleBrailleProxyRequest(
      makeRequest('?url=https://example.com/start.bse'),
      { fetchImpl: fetchMock }
    )

    expect(res.status).toBe(502)
    expect(await res.json()).toEqual({ error: 'upstream-error' })
    expect(fetchMock).toHaveBeenCalledTimes(MAX_REDIRECTS + 1)
  })

  it('上流が text/html やエラーステータスを返した場合は 502 を返すこと', async () => {
    const htmlFetch = vi.fn().mockResolvedValue(
      new Response('<html>error</html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
      })
    )
    const htmlRes = await handleBrailleProxyRequest(
      makeRequest('?url=https://example.com/a.bse'),
      { fetchImpl: htmlFetch }
    )
    expect(htmlRes.status).toBe(502)
    expect(await htmlRes.json()).toEqual({ error: 'upstream-error' })

    const notFoundFetch = vi.fn().mockResolvedValue(new Response('Not Found', { status: 404 }))
    const notFoundRes = await handleBrailleProxyRequest(
      makeRequest('?url=https://example.com/a.bse'),
      { fetchImpl: notFoundFetch }
    )
    expect(notFoundRes.status).toBe(502)
  })

  it('Content-Length 超過時は 413 を返すこと', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('tiny', {
        status: 200,
        headers: { 'Content-Length': '99999999' }
      })
    )

    const res = await handleBrailleProxyRequest(
      makeRequest('?url=https://example.com/a.bse'),
      { fetchImpl: fetchMock, maxBytes: 100 }
    )
    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'file-too-large' })
  })

  it('Content-Length なしのストリームが上限を超えた場合も 413 を返すこと', async () => {
    let cancelled = false
    let pulled = 0
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1
        controller.enqueue(new Uint8Array(6))
        if (pulled >= 10) {
          controller.close()
        }
      },
      cancel() {
        cancelled = true
      }
    })
    const fetchMock = vi.fn().mockResolvedValue(new Response(stream, { status: 200 }))

    const res = await handleBrailleProxyRequest(
      makeRequest('?url=https://example.com/a.bse'),
      { fetchImpl: fetchMock, maxBytes: 10 }
    )

    expect(res.status).toBe(413)
    expect(await res.json()).toEqual({ error: 'file-too-large' })
    expect(cancelled).toBe(true)
    expect(pulled).toBeLessThan(10)
  })

  it('タイムアウト（AbortError）時は 504 を返すこと', async () => {
    const fetchMock = vi.fn().mockImplementation((_url, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('The operation was aborted')
          err.name = 'AbortError'
          reject(err)
        })
      })
    })

    const res = await handleBrailleProxyRequest(
      makeRequest('?url=https://example.com/slow.bse'),
      { fetchImpl: fetchMock, timeoutMs: 10 }
    )
    expect(res.status).toBe(504)
    expect(await res.json()).toEqual({ error: 'timeout' })
  })

  it('resolveHostCheck が false（DNS リバインディング相当）の場合は 400 を返すこと', async () => {
    const fetchMock = vi.fn()
    const res = await handleBrailleProxyRequest(
      makeRequest('?url=https://rebind.example/a.bse'),
      {
        fetchImpl: fetchMock,
        resolveHostCheck: async () => false
      }
    )
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'invalid-url' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
