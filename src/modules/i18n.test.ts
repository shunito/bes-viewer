import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const createMemoryStorage = (): Storage => {
  const store = new Map<string, string>()
  return {
    get length() {
      return store.size
    },
    clear() {
      store.clear()
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null
    },
    removeItem(key: string) {
      store.delete(key)
    },
    setItem(key: string, value: string) {
      store.set(key, String(value))
    }
  }
}

describe('i18n.ts ロケール永続化と html lang 同期テスト', () => {
  beforeEach(() => {
    if (typeof window.localStorage === 'undefined') {
      Object.defineProperty(window, 'localStorage', {
        value: createMemoryStorage(),
        configurable: true,
        writable: true
      })
    }
    window.localStorage.clear()
  })

  afterEach(async () => {
    window.localStorage.clear()
    vi.resetModules()
    const { useI18n } = await import('./i18n')
    useI18n().locale.value = 'ja'
    window.localStorage.clear()
  })

  it('locale 変更時に document.documentElement.lang と localStorage が更新されること', async () => {
    const { useI18n } = await import('./i18n')
    const { locale } = useI18n()

    locale.value = 'en'
    expect(document.documentElement.lang).toBe('en')
    expect(window.localStorage.getItem('unibraille-locale')).toBe('en')

    locale.value = 'ja'
    expect(document.documentElement.lang).toBe('ja')
    expect(window.localStorage.getItem('unibraille-locale')).toBe('ja')
  })

  it('localStorage に保存されたロケールで初期化され document.documentElement.lang も同期されること', async () => {
    window.localStorage.setItem('unibraille-locale', 'en')
    vi.resetModules()

    const { useI18n } = await import('./i18n')
    const { locale } = useI18n()

    expect(locale.value).toBe('en')
    expect(document.documentElement.lang).toBe('en')
  })
})
