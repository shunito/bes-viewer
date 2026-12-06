<template>
  <div
    id="app"
    @dragenter.prevent="onDragEnter"
    @dragover.prevent="onDragOver"
    @dragleave="onDragLeave"
    @drop.prevent="onDrop"
  >
    <div v-if="openFile && isDragging" class="drop-overlay" aria-hidden="true">
      <div class="drop-overlay-box">
        <p class="is-size-4 has-text-weight-bold">{{ t('dropOverlayMessage') }}</p>
      </div>
    </div>

    <header class="site-header">
      <nav class="navbar is-dark" :title="t('title')" id="main-header">
        <div class="navbar-brand">
          <h1 class="navbar-item">{{ t('title') }}</h1>
        </div>

        <div id="navbarMenu" class="navbar-menu is-active">
          <div class="navbar-start">
            <div class="navbar-item">
              <label for="file">{{ t('selectFile') }}</label>
              <input type="file" id="file" name="file" accept=".bes,.brf,.brl,.bse" @change="onFileChange" ref="fileInput" />
            </div>
            <div class="navbar-item">
              <button class="button is-small is-light" id="closeFile" :disabled="isFileClosed" @click="onFileClose">{{ t('closeFile') }}</button>
            </div>
            <div class="navbar-item">
              <o-switch v-model="isYomiChecked" size="small">
                {{ t('yomiLabel') }} {{ isYomiChecked ? t('show') : t('hide') }}
              </o-switch>
            </div>
            <div class="navbar-item">
              <div class="select is-small">
                <select v-model="locale" aria-label="Language">
                  <option value="ja">日本語</option>
                  <option value="en">English</option>
                </select>
              </div>
            </div>
          </div>
          <div class="navbar-end">
            <p class="navbar-item" aria-hidden="true">{{ t('titleBraille') }}</p>
          </div>
        </div>
      </nav>
    </header>

    <div class="container is-fluid">
        <main class="section">
          <p v-if="openFile && errorMessage" role="alert" class="notification is-danger is-light">
            {{ errorMessage }}
          </p>
          <Braille
            :braille="bes"
            :checkYomi="isYomiChecked"
            :isBrf="isBrf"
            :isDragging="isDragging"
            :errorMessage="errorMessage"
            @select-file="triggerFileSelect"
          ></Braille>
        </main>
    </div>

    <footer class="footer">
      <div class="content has-text-centered">
        <p>
          <strong>{{ t('title') }}</strong> by <a href="https://twitter.com/shunito">Shunsuke Ito</a>.
          The <a href="https://github.com/shunito/bes-viewer">source code</a> is licensed <a href="http://opensource.org/licenses/mit-license.php">MIT</a>.
        </p>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, nextTick } from 'vue'
import { OSwitch } from '@oruga-ui/oruga-next'
import Braille from './components/Braille.vue'
import bes2unicode from './modules/bes2unicode'
import brf2unicode from './modules/brf2unicode'
import bse2unicode from './modules/bse2unicode'
import { useI18n } from './modules/i18n'
import {
  FETCH_TIMEOUT_MS,
  MAX_FILE_SIZE_BYTES,
  SUPPORTED_BRAILLE_EXTENSIONS,
  getBrailleExtension,
  validateRemoteBrailleUrl,
  type SupportedBrailleExtension
} from './modules/urlValidator'

const { t, locale } = useI18n()

const isYomiChecked = ref(false)
const openFile = ref(false)
const isBrf = ref(false)
const str = ref('')
const fileInput = ref<HTMLInputElement | null>(null)
const dragCounter = ref(0)
const isDragging = computed(() => dragCounter.value > 0)
const errorMessage = ref('')

const bes = computed(() => str.value)
const isFileClosed = computed(() => !openFile.value)

const triggerFileSelect = () => {
  fileInput.value?.click()
}

const applyBrailleBuffer = (
  ext: SupportedBrailleExtension,
  buffer: ArrayBuffer,
  plainOverride: boolean | null = null
) => {
  const isEnglishBrf = ext === 'brf' || ext === 'brl'
  errorMessage.value = ''
  isBrf.value = isEnglishBrf
  if (ext === 'bes') {
    str.value = bes2unicode(new Uint8Array(buffer))
  } else if (ext === 'bse') {
    str.value = bse2unicode(new Uint8Array(buffer))
  } else {
    str.value = brf2unicode(new TextDecoder('utf-8').decode(buffer))
  }
  if (plainOverride !== null) {
    isYomiChecked.value = plainOverride
  } else if (isEnglishBrf) {
    isYomiChecked.value = false
  }
  openFile.value = true
}

const loadFile = (file: File) => {
  const ext = getBrailleExtension(file.name)
  if (!ext) {
    errorMessage.value = t('unsupportedFileError')
    return
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    errorMessage.value = t('fileTooLargeError')
    return
  }

  errorMessage.value = ''
  const reader = new FileReader()
  reader.onloadend = (theFile) => {
    const target = theFile.target as FileReader
    if (target && target.readyState === FileReader.DONE && target.result instanceof ArrayBuffer) {
      applyBrailleBuffer(ext, target.result)
    }
  }
  reader.readAsArrayBuffer(file)
}

const onFileChange = (event: Event) => {
  const input = event.target as HTMLInputElement
  const files = input.files
  if (!files || !files.length) return
  loadFile(files[0])
}

const hasFiles = (event: DragEvent): boolean => {
  const types = event.dataTransfer?.types
  if (!types) return false
  return Array.from(types).includes('Files')
}

const onDragEnter = (event: DragEvent) => {
  if (!hasFiles(event)) return
  dragCounter.value += 1
}

const onDragOver = (event: DragEvent) => {
  if (hasFiles(event) && event.dataTransfer) {
    event.dataTransfer.dropEffect = 'copy'
  }
}

const onDragLeave = (event: DragEvent) => {
  if (!hasFiles(event)) return
  dragCounter.value = Math.max(0, dragCounter.value - 1)
}

const onDrop = (event: DragEvent) => {
  dragCounter.value = 0
  const file = event.dataTransfer?.files?.[0]
  if (file) {
    loadFile(file)
  }
}

const onFileClose = () => {
  str.value = ''
  openFile.value = false
  isBrf.value = false
  errorMessage.value = ''
  if (fileInput.value) fileInput.value.value = ''
}

const ALLOWED_HASH_TARGET_RE = /^(?:docTop|toc|page[1-9]\d*)$/

const scrollToHashTarget = async () => {
  const rawHash = window.location.hash
  if (!rawHash || rawHash.length <= 1) return

  let targetId: string
  try {
    targetId = decodeURIComponent(rawHash.slice(1))
  } catch {
    return
  }

  if (!ALLOWED_HASH_TARGET_RE.test(targetId)) return

  await nextTick()
  const targetEl = document.getElementById(targetId)
  targetEl?.scrollIntoView?.({ block: 'start' })
}

const parsePlainParam = (raw: string | null): boolean | null => {
  if (raw === null) return null
  const normalized = raw.trim().toLowerCase()
  if (normalized === '1' || normalized === 'true') return true
  if (normalized === '0' || normalized === 'false') return false
  return null
}

const onGetBesUrl = async (rawUrl: string, plainOverride: boolean | null = null) => {
  const validated = validateRemoteBrailleUrl(rawUrl)
  if (!validated.ok) {
    errorMessage.value = t('invalidUrlError')
    return
  }

  errorMessage.value = ''
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

  try {
    const proxyUrl = `/api/fetch-braille?url=${encodeURIComponent(validated.url.toString())}`
    const response = await fetch(proxyUrl, {
      method: 'GET',
      credentials: 'omit',
      signal: controller.signal
    })

    if (!response.ok) {
      if (response.status === 400) {
        errorMessage.value = t('invalidUrlError')
      } else if (response.status === 413) {
        errorMessage.value = t('fileTooLargeError')
      } else {
        errorMessage.value = t('urlLoadError')
      }
      return
    }

    const extHeader = response.headers?.get('x-braille-ext')?.toLowerCase()
    const activeExt = SUPPORTED_BRAILLE_EXTENSIONS.includes(extHeader as SupportedBrailleExtension)
      ? (extHeader as SupportedBrailleExtension)
      : validated.ext

    const contentLengthHeader = response.headers?.get('content-length')
    if (contentLengthHeader) {
      const contentLength = Number(contentLengthHeader)
      if (Number.isFinite(contentLength) && contentLength > MAX_FILE_SIZE_BYTES) {
        errorMessage.value = t('fileTooLargeError')
        return
      }
    }

    const buf = await response.arrayBuffer()
    if (buf.byteLength > MAX_FILE_SIZE_BYTES) {
      errorMessage.value = t('fileTooLargeError')
      return
    }

    applyBrailleBuffer(activeExt, buf, plainOverride)
    await scrollToHashTarget()
  } catch {
    errorMessage.value = t('urlLoadError')
  } finally {
    clearTimeout(timeoutId)
  }
}

onMounted(() => {
  const params = new URL(window.location.href).searchParams
  const initialPlain = parsePlainParam(params.get('plain'))
  if (initialPlain !== null) {
    isYomiChecked.value = initialPlain
  }
  const targetUrl = params.get('url')
  if (targetUrl) {
    onGetBesUrl(targetUrl, initialPlain)
  }
})
</script>

<style>
html {
  overflow-x: clip;
  scroll-padding-top: 4.5rem;
}
.site-header {
  position: sticky;
  top: 0;
  z-index: 30;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.2);
}
#main-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.5rem;
  padding: 0.25rem 0.75rem;
  min-height: 3.25rem;
}
#main-header .navbar-brand {
  min-height: auto;
  align-items: center;
}
#main-header .navbar-brand .navbar-item {
  font-weight: 700;
  white-space: nowrap;
}
#main-header .navbar-menu.is-active {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  flex: 1 1 auto;
  gap: 0.25rem 0.5rem;
  padding: 0;
  background-color: transparent;
  box-shadow: none;
}
#main-header .navbar-start {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.5rem;
  margin-right: auto;
}
#main-header .navbar-end {
  display: flex;
  align-items: center;
  margin-left: auto;
}
#main-header .navbar-item {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.35rem 0.4rem;
}
#main-header input[type="file"] {
  max-width: 16rem;
}
@media (max-width: 1120px) {
  #main-header .navbar-end {
    display: none;
  }
}
@media (max-width: 767px) {
  html {
    scroll-padding-top: 7.5rem;
  }
  #main-header input[type="file"] {
    max-width: 12.5rem;
  }
}
.footer a {
  text-decoration: underline;
}
.drop-overlay {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.5rem;
  background-color: rgba(15, 23, 42, 0.55);
  pointer-events: none;
}
.drop-overlay-box {
  padding: 2rem 2.5rem;
  background-color: #FFFFFF;
  color: #0F172A;
  border: 3px dashed #2563EB;
  border-radius: 14px;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.25);
}
</style>
