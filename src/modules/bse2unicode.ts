import brf2unicode from './brf2unicode'

const BASE_HEADER_SIZE = 512
const BASE_META_OFFSET = 504
const MIN_LINES_PER_PAGE = 10
const MAX_LINES_PER_PAGE = 60

export interface BaseHeaderInfo {
  bodyOffset: number
  linesPerPage: number | null
}

/**
 * Parse the 512-byte BASE format header at the beginning of a .bse file.
 * Returns null if the input does not have a valid BASE header.
 */
export function parseBaseHeader(bytes: Uint8Array): BaseHeaderInfo | null {
  if (bytes.length <= BASE_HEADER_SIZE) {
    return null
  }

  for (let i = 0; i < BASE_HEADER_SIZE; i++) {
    const b = bytes[i]
    if (b === 0x0d || b === 0x0a) {
      return null
    }
  }

  let digits = ''
  for (let i = BASE_META_OFFSET; i < BASE_HEADER_SIZE; i++) {
    const b = bytes[i]
    if (b < 0x30 || b > 0x39) {
      return null
    }
    digits += String.fromCharCode(b)
  }

  const parsedLinesPerPage = Number(digits.slice(-2))
  const linesPerPage =
    parsedLinesPerPage >= MIN_LINES_PER_PAGE && parsedLinesPerPage <= MAX_LINES_PER_PAGE
      ? parsedLinesPerPage
      : null

  let bodyOffset = BASE_HEADER_SIZE
  if (bytes[BASE_HEADER_SIZE] === 0x0d && bytes[BASE_HEADER_SIZE + 1] === 0x0a) {
    bodyOffset = BASE_HEADER_SIZE + 2
  } else if (bytes[BASE_HEADER_SIZE] === 0x0a) {
    bodyOffset = BASE_HEADER_SIZE + 1
  }

  return { bodyOffset, linesPerPage }
}

/**
 * Convert a .bse (BASE or plain NABCC) buffer/string into internal Unicode braille markup.
 */
export default function bse2unicode(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input
  const header = parseBaseHeader(bytes)

  if (!header) {
    return brf2unicode(new TextDecoder('utf-8').decode(bytes))
  }

  const bodyText = new TextDecoder('utf-8').decode(bytes.subarray(header.bodyOffset)).replace(/\x1a+$/, '')

  if (bodyText.includes('\f') || header.linesPerPage === null) {
    return brf2unicode(bodyText)
  }

  const lines = bodyText.split(/\r\n|\n/)
  const pages: string[][] = []
  for (let i = 0; i < lines.length; i += header.linesPerPage) {
    pages.push(lines.slice(i, i + header.linesPerPage))
  }

  while (pages.length > 0 && pages[pages.length - 1].every((line) => line.trim() === '')) {
    pages.pop()
  }

  return pages.map((pageLines) => brf2unicode(pageLines.join('\n'))).join('@PB@')
}
