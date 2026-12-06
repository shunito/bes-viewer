import { describe, it, expect } from 'vitest'
import * as tenji from 'tenji'
import bse2unicode, { parseBaseHeader } from './bse2unicode'
import brf2unicode from './brf2unicode'

function buildBaseHeaderBytes(metaDigits = '01363218', fillByte = 0x20): Uint8Array {
  const header = new Uint8Array(512)
  header.fill(fillByte, 0, 504)
  for (let i = 0; i < 8; i++) {
    header[504 + i] = metaDigits.charCodeAt(i)
  }
  return header
}

function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}

describe('bse2unicode', () => {
  it('BASE ヘッダがない通常の .bse は brf2unicode と完全に一致すること', () => {
    const plain = 'abcde\nfghij\fklmno'
    expect(bse2unicode(plain)).toBe(brf2unicode(plain))
    expect(bse2unicode(new TextEncoder().encode(plain))).toBe(brf2unicode(plain))
  })

  it('512 バイトの BASE ヘッダ（01363218 + CRLF）を除去し、ヘッダの点字が出力されないこと', () => {
    const header = buildBaseHeaderBytes('01363218')
    const body = new TextEncoder().encode('\r\n#BJAHP0 #D"*N"U0\r\n')
    const bytes = concatBytes(header, body)

    const parsedHeader = parseBaseHeader(bytes)
    expect(parsedHeader).toEqual({ bodyOffset: 514, linesPerPage: 18 })

    const unicode = bse2unicode(bytes)
    expect(unicode.startsWith('⠼⠃⠚⠁⠓⠏⠴')).toBe(true)
    expect(unicode).not.toContain('⠴⠂⠒⠖⠒⠆⠂⠦')
    expect(tenji.fromTenji(unicode.replace(/@LB@/g, ''))).toBe('2018ねん 4がつばん')
  })

  it('linesPerPage=18（\\f なし）で 2 ページ分＋末尾空行を渡したとき、@PB@ で 2 ページに分割され末尾空ページが除去されること', () => {
    const header = buildBaseHeaderBytes('01363218')
    const page1 = Array.from({ length: 18 }, (_, i) => (i === 0 ? 'abcde' : '')).join('\r\n')
    const page2 = Array.from({ length: 18 }, (_, i) => (i === 0 ? 'klmno' : '')).join('\r\n')
    const trailingEmpty = '\r\n\r\n\r\n'
    const body = new TextEncoder().encode(`\r\n${page1}\r\n${page2}${trailingEmpty}`)
    const bytes = concatBytes(header, body)

    const unicode = bse2unicode(bytes)
    const pages = unicode.split('@PB@')
    expect(pages).toHaveLength(2)
    expect(pages[0]).toContain('⠁⠃⠉⠙⠑')
    expect(pages[1]).toContain('⠅⠇⠍⠝⠕')
  })

  it('先頭 504 バイトに非 ASCII バイト列が含まれていてもバイト単位で正確に 512 バイト除去されること', () => {
    const header = buildBaseHeaderBytes('01363218')
    // Shift_JIS 相当のバイト列を先頭に埋め込む（改行は含まない）
    header[0] = 0x82
    header[1] = 0xa0
    header[2] = 0x82
    header[3] = 0xa2

    const body = new TextEncoder().encode('\r\n@W3"*B')
    const bytes = concatBytes(header, body)

    const unicode = bse2unicode(bytes)
    expect(unicode).toBe(brf2unicode('@W3"*B'))
    expect(tenji.fromTenji(unicode)).toBe('しょーがい')
  })

  it('ヘッダあり＋\\f ありの場合は \\f による改ページのみが使われ二重改ページにならないこと', () => {
    const header = buildBaseHeaderBytes('01363218')
    const bodyText = Array.from({ length: 20 }, () => 'a').join('\n') + '\f' + 'b\nc\n'
    const bytes = concatBytes(header, new TextEncoder().encode(`\r\n${bodyText}`))

    const unicode = bse2unicode(bytes)
    const pages = unicode.split('@PB@')
    expect(pages).toHaveLength(2)
    expect(pages[0]).toContain('⠁')
    expect(pages[1]).toContain('⠃@LB@⠉')
  })

  it('512 バイト目の次の 2 桁が 10..60 の範囲外なら linesPerPage は null になり強制改ページしないこと', () => {
    const header = buildBaseHeaderBytes('01363200')
    const bodyText = Array.from({ length: 25 }, () => 'a').join('\n')
    const bytes = concatBytes(header, new TextEncoder().encode(`\r\n${bodyText}`))

    expect(parseBaseHeader(bytes)).toEqual({ bodyOffset: 514, linesPerPage: null })
    const unicode = bse2unicode(bytes)
    expect(unicode).not.toContain('@PB@')
  })
})
