import { ref, computed } from 'vue'

export type Locale = 'ja' | 'en'

const LOCALE_STORAGE_KEY = 'unibraille-locale'

const messages = {
  ja: {
    title: 'UniBraille Viewer β',
    titleBraille: '⠬⠇⠐⠭⠛⠃⠙⠀⠘⠭⠒⠁⠒',
    selectFile: 'ファイル',
    closeFile: 'ファイルを閉じる',
    yomiLabel: '読み',
    show: '表示',
    hide: '非表示',
    placeholder: 'ファイルを選択してください',
    welcomeHeading: '点字ファイルをブラウザで閲覧',
    welcomeDescription: 'BES・BRF・BRL・BSE 形式の点字ファイルを Unicode 点字で表示します。ローカルから開いたファイルはブラウザ内でのみ処理され、外部に送信されません。',
    dropzoneHint: 'ここにファイルをドラッグ＆ドロップ、またはボタンから選択',
    dropzoneActive: 'ここにドロップしてファイルを開く',
    selectFileButton: 'ファイルを選択',
    supportedFormats: '対応形式: .bes / .brf / .brl / .bse',
    tipsHeading: '使い方のポイント',
    tipYomi: 'ヘッダーの「読み」スイッチで、日本語のかなや英語平文を並べて表示できます',
    tipUrl: 'URL の ?url=... で外部の点字ファイル（HTTPS）を開けます（&plain=1 で読み表示）',
    tipClose: '閲覧中は「ファイルを閉じる」ボタンでいつでも初期画面に戻せます',
    unsupportedFileError: '対応していないファイル形式です（.bes / .brf / .brl / .bse を選択してください）。',
    invalidUrlError: 'この URL は読み込めません（HTTPS の公開 URL で .bes / .brf / .brl / .bse ファイルを指定してください）。',
    urlLoadError: 'URL からファイルを読み込めませんでした。URL や接続先をご確認ください。',
    fileTooLargeError: 'ファイルサイズが大きすぎます（10MB 以下のファイルを選択してください）。',
    dropOverlayMessage: 'ファイルをドロップして開く',
    backToToc: 'もくじへ もどる',
    toc: '目次',
    pageNumber: '{n}ページ',
    backToTocBraille: '⠾⠩⠐⠳⠯⠀⠾⠐⠞⠙'
  },
  en: {
    title: 'UniBraille Viewer β',
    titleBraille: '⠠⠥⠝⠊⠠⠃⠗⠁⠊⠇⠇⠑⠀⠠⠧⠊⠑⠺⠑⠗',
    selectFile: 'File',
    closeFile: 'Close File',
    yomiLabel: 'Plain Text',
    show: 'Show',
    hide: 'Hide',
    placeholder: 'Please select a file',
    welcomeHeading: 'View braille files in your browser',
    welcomeDescription: 'Displays BES, BRF, BRL, and BSE braille files as Unicode braille. Local files are processed entirely in your browser and never uploaded.',
    dropzoneHint: 'Drag and drop a file here, or choose one below',
    dropzoneActive: 'Drop file here to open',
    selectFileButton: 'Choose File',
    supportedFormats: 'Supported formats: .bes / .brf / .brl / .bse',
    tipsHeading: 'Quick Tips',
    tipYomi: 'Toggle "Plain Text" in the header to display Japanese kana or English text alongside braille',
    tipUrl: 'Open remote braille files via HTTPS with ?url=... (add &plain=1 to show plain text)',
    tipClose: 'Use "Close File" at any time to return to this screen',
    unsupportedFileError: 'Unsupported file format. Please select a .bes, .brf, .brl, or .bse file.',
    invalidUrlError: 'This URL cannot be loaded. Please specify a public HTTPS URL ending in .bes, .brf, .brl, or .bse.',
    urlLoadError: 'Failed to load the file from the URL. Please check the URL and try again.',
    fileTooLargeError: 'The file is too large. Please select a file of 10 MB or smaller.',
    dropOverlayMessage: 'Drop file to open',
    backToToc: 'Back to TOC',
    toc: 'TOC',
    pageNumber: 'Page {n}',
    backToTocBraille: '⠃⠁⠉⠅⠀⠞⠕⠀⠞⠕⠉'
  }
}

const readSavedLocale = (): Locale | null => {
  try {
    if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') {
      return null
    }
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY)
    return saved === 'ja' || saved === 'en' ? saved : null
  } catch {
    return null
  }
}

const saveLocale = (val: Locale): void => {
  try {
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, val)
    }
  } catch {
    // Ignore storage errors (e.g., private browsing or restricted storage)
  }
}

const getInitialLocale = (): Locale => {
  const saved = readSavedLocale()
  if (saved) {
    return saved
  }
  if (typeof navigator === 'undefined') {
    return 'en'
  }
  const lang = navigator.language || 'en'
  return lang.startsWith('ja') ? 'ja' : 'en'
}

const syncDocumentLang = (val: Locale): void => {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = val
  }
}

const currentLocale = ref<Locale>(getInitialLocale())

syncDocumentLang(currentLocale.value)

export function useI18n() {
  const t = (key: keyof typeof messages['ja']) => {
    return messages[currentLocale.value]?.[key] || messages['en'][key]
  }

  const locale = computed({
    get: () => currentLocale.value,
    set: (val: Locale) => {
      currentLocale.value = val
      syncDocumentLang(val)
      saveLocale(val)
    }
  })

  return {
    t,
    locale
  }
}
