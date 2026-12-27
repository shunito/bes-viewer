<template>
  <section v-if="isFileClose" class="welcome-panel">
    <h2 class="title is-3 is-size-4-mobile welcome-heading">{{ t('welcomeHeading') }}</h2>
    <p class="welcome-description">{{ t('welcomeDescription') }}</p>

    <div class="dropzone" :class="{ 'is-dragging': isDragging }">
      <svg
        class="dropzone-icon"
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.75"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <path d="M12 16V4" />
        <path d="m7 9 5-5 5 5" />
        <path d="M20 16v3a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3" />
      </svg>
      <p class="dropzone-title">{{ isDragging ? t('dropzoneActive') : t('placeholder') }}</p>
      <p class="dropzone-hint">{{ t('dropzoneHint') }}</p>
      <button
        type="button"
        class="button is-link dropzone-button"
        aria-describedby="supported-formats"
        @click="emit('select-file')"
      >
        {{ t('selectFileButton') }}
      </button>
      <p id="supported-formats" class="dropzone-formats">{{ t('supportedFormats') }}</p>
    </div>

    <p v-if="errorMessage" role="alert" class="notification is-danger is-light welcome-error">
      {{ errorMessage }}
    </p>

    <div class="welcome-tips">
      <h3 class="title is-6 welcome-tips-heading">{{ t('tipsHeading') }}</h3>
      <ul class="welcome-tips-list">
        <li>{{ t('tipYomi') }}</li>
        <li>{{ t('tipUrl') }}</li>
        <li>{{ t('tipClose') }}</li>
      </ul>
    </div>
  </section>
  <div v-else class="besbody is-size-3 is-size-5-mobile" role="document" id="docTop">
    <h1 v-if="bes.docTitle">{{ bes.docTitle }}</h1>
    <p v-if="checkYomi">{{ tenji2yomi(bes.docTitle) }}</p>
    <nav v-if="bes.title" :aria-label="t('toc')" class="toc content" id="toc">
      <ol>
        <li v-for="(title,pno) in bes.title" :key="pno">
          <a :href="'#page'+(pno+1)">{{ tocTitle(title, pno + 1) }}</a>
          <p v-if="checkYomi" class="toc-yomi">{{ tenji2yomi(title) }}</p>
        </li>
      </ol>
    </nav>
    <article>
      <section v-for="(page,pno) in bes.body" :key="pno" class="columns page" :id="'page'+(pno+1)">
        <div class="column">
        <template v-for="(line,lno) in page" :key="lno">
          <hr v-if="line === '@HR@'">
          <h1 v-else-if="line.slice(0,4) ==='@H1@'">{{line.slice(4)}}</h1>
          <h2 v-else-if="line.slice(0,4) ==='@H2@'">{{line.slice(4)}}</h2>
          <p v-else-if="line.length === 0"><br /></p>
          <p v-else>{{line}}</p>
        </template>
        <p class="is-size-6 has-text-right">
          <a href="#docTop" aria-labelledby="toc"><span class="icon">↑</span>{{ t('backToTocBraille') }}</a>
        </p>
        </div>
        <div v-if="checkYomi" class="column is-one-third yomi">
          <template v-for="(line,lno) in page" :key="lno">
            <hr v-if="line === '@HR@'">
            <h1 v-else-if="line.slice(0,4) ==='@H1@'">{{ tenji2yomi(line.slice(4)) }}</h1>
            <h2 v-else-if="line.slice(0,4) ==='@H2@'">{{ tenji2yomi(line.slice(4)) }}</h2>
            <p v-else-if="line.length === 0"><br /></p>
            <p v-else>{{ tenji2yomi(line) }}</p>
          </template>
          <p class="is-size-6 has-text-right">
            <a href="#docTop"><span class="icon">↑</span>{{ t('backToToc') }}</a>
          </p>
        </div>
      </section>
    </article>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import * as tenji from 'tenji'
// OIcon removed; not needed for tests
import { splitbraille, type ParsedBraille } from '@/modules/brailleParser'
import { unicode2brf } from '../modules/brf2unicode'
import { decodeUEB } from '../modules/uebDecoder'
import { useI18n } from '../modules/i18n'

const { t } = useI18n()

const emit = defineEmits<{
  (e: 'select-file'): void;
}>()

const props = withDefaults(defineProps<{
  braille?: string;
  checkYomi?: boolean;
  isBrf?: boolean;
  isDragging?: boolean;
  errorMessage?: string;
}>(), {
  braille: '',
  checkYomi: false,
  isBrf: false,
  isDragging: false,
  errorMessage: ''
})

const isFileClose = computed(() => props.braille.length === 0)
const bes = computed((): ParsedBraille => splitbraille(props.braille))

function tocTitle(title: string, page: number): string {
  return /^\u2800+$/.test(title) ? t('pageNumber').replace('{n}', String(page)) : title
}

function tenji2yomi(str: string | false): string {
  if (str === false) return ''
  let line = str
  if (line.slice(0, 4) === '@H1@') line = line.slice(4)
  if (line.slice(0, 4) === '@H2@') line = line.slice(4)
  if (line.slice(0, 4) === '@HR@') return '<hr />'
  if (line.length === 0) return '<br />'
  if (props.isBrf) {
    return decodeUEB(unicode2brf(line))
  }
  return tenji.fromTenji(line)
}
</script>

<style>
.besbody {
  font-family: "Apple Braille", "Segoe UI Symbol", Braille6, monospace;
}
.toc {
  padding-bottom: 2rem;
  border-bottom: 2px solid #CCC;
}
.page {
  position: relative;
  padding: 2rem 0 2rem 0;
  border-bottom: 2px solid #999;
}
.yomi {
  padding: 1rem;
  font-size: 1rem;
  border: 1px solid #CCC;
  white-space: pre-wrap;
  font-family: monospace;
}
.toc-yomi{
  font-size: 1rem;
  color: #333;
}
.welcome-panel {
  max-width: 42rem;
  margin: 0 auto;
  color: #1E293B;
}
.welcome-heading {
  color: #0F172A;
  margin-bottom: 0.75rem;
}
.welcome-description {
  color: #334155;
  line-height: 1.65;
  margin-bottom: 1.5rem;
}
.dropzone {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 0.625rem;
  padding: 2.25rem 1.5rem;
  background-color: #F8FAFC;
  border: 2px dashed #94A3B8;
  border-radius: 12px;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}
.dropzone.is-dragging {
  border-color: #2563EB;
  background-color: #EFF6FF;
}
.dropzone-icon {
  width: 2.5rem;
  height: 2.5rem;
  color: #1E293B;
}
.dropzone-title {
  font-size: 1.25rem;
  font-weight: 700;
  color: #0F172A;
}
.dropzone-hint {
  color: #475569;
  font-size: 0.95rem;
}
.dropzone-button {
  min-block-size: 44px;
  margin-top: 0.25rem;
  padding-inline: 1.25rem;
  font-weight: 600;
}
.dropzone-button:focus-visible {
  outline: 3px solid #2563EB;
  outline-offset: 2px;
}
.dropzone-formats {
  color: #475569;
  font-size: 0.875rem;
}
.welcome-error {
  margin-top: 1rem;
}
.welcome-tips {
  margin-top: 1.75rem;
  padding: 1.25rem 1.5rem;
  background-color: #F8FAFC;
  border: 1px solid #E2E8F0;
  border-radius: 10px;
}
.welcome-tips-heading {
  color: #0F172A;
  margin-bottom: 0.5rem;
}
.welcome-tips-list {
  margin: 0;
  padding-left: 1.25rem;
  color: #334155;
  line-height: 1.7;
  font-size: 0.95rem;
}
@media (prefers-reduced-motion: reduce) {
  .dropzone {
    transition: none;
  }
}
</style>
