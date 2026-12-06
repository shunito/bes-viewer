import { defineConfig } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'unibraille-viewer',
    compatibilityDate: '2026-12-06',
    assets: {
      notFoundHandling: 'single-page-application',
    },
    domains: ['unibraille.studio-ito.net'],
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
  },
})
