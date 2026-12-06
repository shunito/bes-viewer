import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath, URL } from 'node:url'
import { lookup } from 'node:dns/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleBrailleProxyRequest } from './src/modules/brailleProxy'
import { isPrivateOrLocalHost } from './src/modules/urlValidator'

function toHeaderValue(val: string | string[] | undefined): string | undefined {
  if (typeof val === 'string') return val
  if (Array.isArray(val) && val.length > 0) return val[0]
  return undefined
}

async function resolvePublicHostCheck(hostname: string): Promise<boolean> {
  try {
    const records = await lookup(hostname, { all: true, verbatim: true })
    if (records.length === 0) {
      return false
    }
    return records.every((entry) => !isPrivateOrLocalHost(entry.address))
  } catch {
    return false
  }
}

function brailleProxyDevPlugin(): Plugin {
  return {
    name: 'braille-proxy-dev',
    configureServer(server) {
      server.middlewares.use(
        '/api/fetch-braille',
        async (req: IncomingMessage & { originalUrl?: string }, res: ServerResponse) => {
          const targetPath = req.originalUrl ?? `/api/fetch-braille${req.url || ''}`
          const host = req.headers.host || 'localhost:5173'
          const headers = new Headers()

          const origin = toHeaderValue(req.headers.origin)
          if (origin) headers.set('origin', origin)

          const secFetchSite = toHeaderValue(req.headers['sec-fetch-site'])
          if (secFetchSite) headers.set('sec-fetch-site', secFetchSite)

          const webRequest = new Request(`http://${host}${targetPath}`, {
            method: req.method || 'GET',
            headers
          })

          const response = await handleBrailleProxyRequest(webRequest, {
            resolveHostCheck: resolvePublicHostCheck
          })

          res.statusCode = response.status
          response.headers.forEach((value, key) => {
            res.setHeader(key, value)
          })
          const body = Buffer.from(await response.arrayBuffer())
          res.end(body)
        }
      )
    }
  }
}

export default defineConfig({
  plugins: [
    vue(),
    brailleProxyDevPlugin(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        navigateFallbackDenylist: [/^\/api\//]
      },
      includeAssets: [
        'favicon.ico',
        'favicon.svg',
        'img/icons/apple-touch-icon.png',
        'img/icons/safari-pinned-tab.svg'
      ],
      manifest: {
        name: 'UniBraille Viewer',
        short_name: 'UniBraille',
        description: 'UniBraille Viewer - BES / BRF / BRL / BSE braille file viewer',
        theme_color: '#1E293B',
        background_color: '#0F172A',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: '/img/icons/android-chrome-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/img/icons/android-chrome-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/img/icons/android-chrome-maskable-192x192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'maskable'
          },
          {
            src: '/img/icons/android-chrome-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      }
    })
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  build: {
    cssMinify: 'esbuild'
  },
  optimizeDeps: {
    include: ['tenji']
  }
})
