import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import Oruga from '@oruga-ui/oruga-next'
import App from './App.vue'
import { useI18n } from './modules/i18n'
import { MAX_FILE_SIZE_BYTES } from './modules/urlValidator'

describe('App.vue ドラッグ＆ドロップおよび外部 URL テスト', () => {
  beforeEach(() => {
    const { locale } = useI18n()
    locale.value = 'ja'
    window.history.replaceState({}, '', '/')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    window.history.replaceState({}, '', '/')
  })

  const mountApp = () =>
    mount(App, {
      global: {
        plugins: [Oruga]
      }
    })

  it('初期画面に使い方の説明とドロップゾーンが表示されること', () => {
    const wrapper = mountApp()
    expect(wrapper.text()).toContain('点字ファイルをブラウザで閲覧')
    expect(wrapper.text()).toContain('ここにファイルをドラッグ＆ドロップ、またはボタンから選択')
  })

  it('.brf ファイルをドラッグ＆ドロップすると点字内容が表示され、閉じると初期画面に戻ること', async () => {
    const wrapper = mountApp()
    const file = new File(['abcde'], 'sample.brf', { type: 'text/plain' })

    await wrapper.find('#app').trigger('dragenter', {
      dataTransfer: { types: ['Files'] }
    })
    expect(wrapper.find('.dropzone').classes()).toContain('is-dragging')

    await wrapper.find('#app').trigger('drop', {
      dataTransfer: {
        types: ['Files'],
        files: [file]
      }
    })

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('⠁⠃⠉⠙⠑')
    })
    expect(wrapper.find('.welcome-panel').exists()).toBe(false)

    await wrapper.find('#closeFile').trigger('click')
    expect(wrapper.find('.welcome-panel').exists()).toBe(true)
    expect(wrapper.text()).toContain('ファイルを選択してください')
  })

  it('非対応拡張子 (.txt) をドロップするとエラーメッセージが表示されること', async () => {
    const wrapper = mountApp()
    const invalidFile = new File(['hello'], 'notes.txt', { type: 'text/plain' })

    await wrapper.find('#app').trigger('drop', {
      dataTransfer: {
        types: ['Files'],
        files: [invalidFile]
      }
    })

    const alert = wrapper.find('[role="alert"]')
    expect(alert.exists()).toBe(true)
    expect(alert.text()).toContain('対応していないファイル形式です')
    expect(wrapper.find('.welcome-panel').exists()).toBe(true)
  })

  it('サイズ上限 (10MB) を超えるファイルをドロップするとエラーメッセージが表示されること', async () => {
    const wrapper = mountApp()
    const oversizedFile = new File(['abc'], 'large.brf', { type: 'text/plain' })
    Object.defineProperty(oversizedFile, 'size', { value: MAX_FILE_SIZE_BYTES + 1 })

    await wrapper.find('#app').trigger('drop', {
      dataTransfer: {
        types: ['Files'],
        files: [oversizedFile]
      }
    })

    const alert = wrapper.find('[role="alert"]')
    expect(alert.exists()).toBe(true)
    expect(alert.text()).toContain('ファイルサイズが大きすぎます')
  })

  it('不正な ?url= パラメータ（http:// や 127.0.0.1）では fetch を呼ばずエラー表示すること', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    window.history.replaceState({}, '', '/?url=http://example.com/sample.brf')
    const wrapperHttp = mountApp()
    expect(fetchMock).not.toHaveBeenCalled()
    await vi.waitFor(() => {
      expect(wrapperHttp.find('[role="alert"]').text()).toContain('この URL は読み込めません')
    })

    window.history.replaceState({}, '', '/?url=https://127.0.0.1/sample.brf')
    const wrapperLocal = mountApp()
    expect(fetchMock).not.toHaveBeenCalled()
    await vi.waitFor(() => {
      expect(wrapperLocal.find('[role="alert"]').text()).toContain('この URL は読み込めません')
    })
  })

  it('安全な HTTPS の ?url= 指定時は /api/fetch-braille 経由で取得し表示すること', async () => {
    const encoded = new TextEncoder().encode('abcde').buffer
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({
        'content-length': String(encoded.byteLength),
        'x-braille-ext': 'brf'
      }),
      arrayBuffer: async () => encoded
    })
    vi.stubGlobal('fetch', fetchMock)

    window.history.replaceState({}, '', '/?url=https://example.com/sample.brf')
    const wrapper = mountApp()

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('⠁⠃⠉⠙⠑')
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/fetch-braille?url=https%3A%2F%2Fexample.com%2Fsample.brf',
      expect.objectContaining({
        method: 'GET',
        credentials: 'omit'
      })
    )
  })

  it('/api/fetch-braille が 413 / 400 を返したとき適切なエラーメッセージを表示すること', async () => {
    const fetchTooLarge = vi.fn().mockResolvedValue({
      ok: false,
      status: 413,
      headers: new Headers()
    })
    vi.stubGlobal('fetch', fetchTooLarge)

    window.history.replaceState({}, '', '/?url=https://example.com/huge.brf')
    const wrapperLarge = mountApp()
    await vi.waitFor(() => {
      expect(wrapperLarge.find('[role="alert"]').text()).toContain('ファイルサイズが大きすぎます')
    })

    const fetchInvalid = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      headers: new Headers()
    })
    vi.stubGlobal('fetch', fetchInvalid)

    window.history.replaceState({}, '', '/?url=https://example.com/redirect-bad.brf')
    const wrapperInvalid = mountApp()
    await vi.waitFor(() => {
      expect(wrapperInvalid.find('[role="alert"]').text()).toContain('この URL は読み込めません')
    })
  })

  it('512 バイト BASE ヘッダ付き .bse を ?url= やドロップで読み込むとヘッダ除去され日本語読みできること', async () => {
    const header = ' '.repeat(504) + '01363218'
    const bseBytes = new TextEncoder().encode(`${header}\r\n#BJAHP0 #D"*N"U0\r\n`)
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({
        'content-length': String(bseBytes.byteLength),
        'x-braille-ext': 'bse'
      }),
      arrayBuffer: async () => bseBytes.buffer
    })
    vi.stubGlobal('fetch', fetchMock)

    window.history.replaceState({}, '', '/?url=https://www.mhlw.go.jp/tenji/bse/file01-01.BSE')
    const wrapper = mountApp()

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('⠼⠃⠚⠁⠓⠏⠴')
    })
    // BASE ヘッダ末尾 "01363218" の点字が本文や見出しに含まれないこと
    expect(wrapper.text()).not.toContain('⠴⠂⠒⠖⠒⠆⠂⠦')

    // 「読み」スイッチを ON にすると日本語かなとして表示されること
    const yomiCheckbox = wrapper.find('input[type="checkbox"]')
    await yomiCheckbox.setValue(true)
    expect(wrapper.text()).toContain('2018ねん 4がつばん')

    // 同じ BASE ヘッダ付き .bse をドロップした場合も同様に読み取れること
    await wrapper.find('#closeFile').trigger('click')
    const droppedFile = new File([bseBytes], 'file01-01.BSE', { type: 'application/octet-stream' })
    await wrapper.find('#app').trigger('drop', {
      dataTransfer: {
        types: ['Files'],
        files: [droppedFile]
      }
    })

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('⠼⠃⠚⠁⠓⠏⠴')
    })
    expect(wrapper.text()).toContain('2018ねん 4がつばん')
  })

  it('?url= のレスポンスサイズが 10MB を超える場合は読み込みを拒否すること', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-length': String(MAX_FILE_SIZE_BYTES + 1) }),
      arrayBuffer: async () => new ArrayBuffer(0)
    })
    vi.stubGlobal('fetch', fetchMock)

    window.history.replaceState({}, '', '/?url=https://example.com/huge.brf')
    const wrapper = mountApp()

    await vi.waitFor(() => {
      expect(wrapper.find('[role="alert"]').text()).toContain('ファイルサイズが大きすぎます')
    })
  })

  it('?url=...#page2 指定時は読み込み完了後に #page2 へ scrollIntoView すること', async () => {
    const encoded = new TextEncoder().encode('page1\fpage2').buffer
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({
        'content-length': String(encoded.byteLength),
        'x-braille-ext': 'brf'
      }),
      arrayBuffer: async () => encoded
    })
    vi.stubGlobal('fetch', fetchMock)

    const originalDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
    const scrollIntoViewMock = vi.fn()
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: scrollIntoViewMock
    })

    try {
      window.history.replaceState({}, '', '/?url=https://example.com/sample.brf#page2')
      const wrapper = mount(App, {
        attachTo: document.body,
        global: {
          plugins: [Oruga]
        }
      })

      try {
        await vi.waitFor(() => {
          expect(scrollIntoViewMock).toHaveBeenCalledWith({ block: 'start' })
        })
        expect(scrollIntoViewMock).toHaveBeenCalledTimes(1)
        expect(scrollIntoViewMock.mock.instances[0]).toBe(wrapper.find('#page2').element)
      } finally {
        wrapper.unmount()
      }
    } finally {
      if (originalDesc) {
        Object.defineProperty(Element.prototype, 'scrollIntoView', originalDesc)
      } else {
        delete (Element.prototype as unknown as Record<string, unknown>).scrollIntoView
      }
    }
  })

  it('許可外のハッシュ (#main-header) や存在しないページ (#page99) では scrollIntoView を呼ばないこと', async () => {
    const encoded = new TextEncoder().encode('page1\fpage2').buffer
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve({
        ok: true,
        status: 200,
        headers: new Headers({
          'content-length': String(encoded.byteLength),
          'x-braille-ext': 'brf'
        }),
        arrayBuffer: async () => encoded.slice(0)
      })
    )
    vi.stubGlobal('fetch', fetchMock)

    const originalDesc = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
    const scrollIntoViewMock = vi.fn()
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: scrollIntoViewMock
    })

    try {
      window.history.replaceState({}, '', '/?url=https://example.com/sample.brf#main-header')
      const wrapperDisallowed = mount(App, {
        attachTo: document.body,
        global: {
          plugins: [Oruga]
        }
      })
      try {
        await vi.waitFor(() => {
          expect(wrapperDisallowed.find('#page2').exists()).toBe(true)
        })
        expect(scrollIntoViewMock).not.toHaveBeenCalled()
      } finally {
        wrapperDisallowed.unmount()
      }

      window.history.replaceState({}, '', '/?url=https://example.com/sample.brf#page99')
      const wrapperMissing = mount(App, {
        attachTo: document.body,
        global: {
          plugins: [Oruga]
        }
      })
      try {
        await vi.waitFor(() => {
          expect(wrapperMissing.find('#page2').exists()).toBe(true)
        })
        expect(scrollIntoViewMock).not.toHaveBeenCalled()
      } finally {
        wrapperMissing.unmount()
      }
    } finally {
      if (originalDesc) {
        Object.defineProperty(Element.prototype, 'scrollIntoView', originalDesc)
      } else {
        delete (Element.prototype as unknown as Record<string, unknown>).scrollIntoView
      }
    }
  })

  it('?url=...&plain=1 指定時は .bse 読み込み後に自動で「読み」が ON になること', async () => {
    const header = ' '.repeat(504) + '01363218'
    const bseBytes = new TextEncoder().encode(`${header}\r\n#BJAHP0 #D"*N"U0\r\n`)
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({
        'content-length': String(bseBytes.byteLength),
        'x-braille-ext': 'bse'
      }),
      arrayBuffer: async () => bseBytes.buffer
    })
    vi.stubGlobal('fetch', fetchMock)

    window.history.replaceState({}, '', '/?url=https://www.mhlw.go.jp/tenji/bse/file01-01.BSE&plain=1')
    const wrapper = mountApp()

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('2018ねん 4がつばん')
    })
    const yomiCheckbox = wrapper.find('input[type="checkbox"]').element as HTMLInputElement
    expect(yomiCheckbox.checked).toBe(true)
  })

  it('?url=...&plain=TRUE 指定時は .brf でも「読み」が OFF に戻らず英語平文が表示されること', async () => {
    const encoded = new TextEncoder().encode('abcde').buffer
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({
        'content-length': String(encoded.byteLength),
        'x-braille-ext': 'brf'
      }),
      arrayBuffer: async () => encoded
    })
    vi.stubGlobal('fetch', fetchMock)

    window.history.replaceState({}, '', '/?url=https://example.com/sample.brf&plain=TRUE')
    const wrapper = mountApp()

    await vi.waitFor(() => {
      expect(wrapper.text()).toContain('abcde')
    })
    const yomiCheckbox = wrapper.find('input[type="checkbox"]').element as HTMLInputElement
    expect(yomiCheckbox.checked).toBe(true)
  })

  it('?plain=invalid のような不正な値では「読み」が ON にならず初期状態（OFF）のままであること', async () => {
    window.history.replaceState({}, '', '/?plain=invalid')
    const wrapper = mountApp()

    const yomiCheckbox = wrapper.find('input[type="checkbox"]').element as HTMLInputElement
    expect(yomiCheckbox.checked).toBe(false)
  })
})
