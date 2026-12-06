import { describe, it, expect } from 'vitest'
import {
  getBrailleExtension,
  isPrivateOrLocalHost,
  validateRemoteBrailleUrl
} from './urlValidator'

describe('urlValidator', () => {
  describe('getBrailleExtension', () => {
    it('対応拡張子 (.bes, .brf, .brl, .bse) を小文字化して返すこと', () => {
      expect(getBrailleExtension('sample.bes')).toBe('bes')
      expect(getBrailleExtension('/path/to/BOOK.BRF')).toBe('brf')
      expect(getBrailleExtension('data.brl')).toBe('brl')
      expect(getBrailleExtension('test.Bse')).toBe('bse')
    })

    it('拡張子なし・非対応拡張子・ディレクトリ名の拡張子偽装は null を返すこと', () => {
      expect(getBrailleExtension('bes')).toBeNull()
      expect(getBrailleExtension('.bes')).toBeNull()
      expect(getBrailleExtension('/dir.bes/readme')).toBeNull()
      expect(getBrailleExtension('notes.txt')).toBeNull()
    })
  })

  describe('isPrivateOrLocalHost', () => {
    it('localhost・ローカルドメイン・予約/プライベート IPv4 を拒否すること', () => {
      expect(isPrivateOrLocalHost('localhost')).toBe(true)
      expect(isPrivateOrLocalHost('localhost.')).toBe(true)
      expect(isPrivateOrLocalHost('app.localhost')).toBe(true)
      expect(isPrivateOrLocalHost('printer.local')).toBe(true)
      expect(isPrivateOrLocalHost('api.internal')).toBe(true)
      expect(isPrivateOrLocalHost('127.0.0.1')).toBe(true)
      expect(isPrivateOrLocalHost('0.0.0.0')).toBe(true)
      expect(isPrivateOrLocalHost('10.0.0.1')).toBe(true)
      expect(isPrivateOrLocalHost('100.64.0.1')).toBe(true)
      expect(isPrivateOrLocalHost('169.254.169.254')).toBe(true)
      expect(isPrivateOrLocalHost('172.16.0.1')).toBe(true)
      expect(isPrivateOrLocalHost('172.31.255.254')).toBe(true)
      expect(isPrivateOrLocalHost('192.0.0.1')).toBe(true)
      expect(isPrivateOrLocalHost('192.0.2.1')).toBe(true)
      expect(isPrivateOrLocalHost('192.168.1.1')).toBe(true)
      expect(isPrivateOrLocalHost('198.18.0.1')).toBe(true)
      expect(isPrivateOrLocalHost('198.51.100.1')).toBe(true)
      expect(isPrivateOrLocalHost('203.0.113.1')).toBe(true)
      expect(isPrivateOrLocalHost('224.0.0.1')).toBe(true)
      expect(isPrivateOrLocalHost('255.255.255.255')).toBe(true)
    })

    it('IPv6 のローカル・リンクローカル・ULA・マルチキャスト・IPv4-mapped アドレスを拒否すること', () => {
      expect(isPrivateOrLocalHost('[::1]')).toBe(true)
      expect(isPrivateOrLocalHost('[::]')).toBe(true)
      expect(isPrivateOrLocalHost('[fe80::1]')).toBe(true)
      expect(isPrivateOrLocalHost('[fd00::1]')).toBe(true)
      expect(isPrivateOrLocalHost('[ff02::1]')).toBe(true)
      expect(isPrivateOrLocalHost('[::ffff:127.0.0.1]')).toBe(true)
      expect(isPrivateOrLocalHost('[::ffff:7f00:1]')).toBe(true)
      expect(isPrivateOrLocalHost('[::ffff:192.168.0.1]')).toBe(true)
    })

    it('パブリックなホスト名やパブリック IP は許可すること', () => {
      expect(isPrivateOrLocalHost('example.com')).toBe(false)
      expect(isPrivateOrLocalHost('172.32.0.1')).toBe(false)
      expect(isPrivateOrLocalHost('8.8.8.8')).toBe(false)
    })
  })

  describe('validateRemoteBrailleUrl', () => {
    it('HTTPS の公開 URL（対応拡張子）を許可すること', () => {
      const res = validateRemoteBrailleUrl('https://example.com/books/sample.brf?v=1')
      expect(res.ok).toBe(true)
      if (res.ok) {
        expect(res.ext).toBe('brf')
        expect(res.url.href).toBe('https://example.com/books/sample.brf?v=1')
      }
    })

    it('http / data / javascript / file / 相対 URL を拒否すること', () => {
      expect(validateRemoteBrailleUrl('http://example.com/sample.brf').ok).toBe(false)
      expect(validateRemoteBrailleUrl('data:text/plain;base64,YWJj.brf').ok).toBe(false)
      expect(validateRemoteBrailleUrl('javascript:alert(1)//.brf').ok).toBe(false)
      expect(validateRemoteBrailleUrl('file:///etc/passwd.bes').ok).toBe(false)
      expect(validateRemoteBrailleUrl('/local/sample.bes').ok).toBe(false)
    })

    it('クエリやフラグメントによる拡張子偽装を拒否すること', () => {
      expect(validateRemoteBrailleUrl('https://example.com/steal?x=.brf').ok).toBe(false)
      expect(validateRemoteBrailleUrl('https://example.com/steal#.bes').ok).toBe(false)
    })

    it('認証情報付き URL・非標準ポート・ローカル/プライベートホストを拒否し、:443 は許可すること', () => {
      expect(validateRemoteBrailleUrl('https://user:pass@example.com/a.brf').ok).toBe(false)
      expect(validateRemoteBrailleUrl('https://example.com:8443/a.brf').ok).toBe(false)
      expect(validateRemoteBrailleUrl('https://example.com:443/a.brf').ok).toBe(true)
      expect(validateRemoteBrailleUrl('https://localhost/a.brf').ok).toBe(false)
      expect(validateRemoteBrailleUrl('https://127.0.0.1/a.brf').ok).toBe(false)
      expect(validateRemoteBrailleUrl('https://169.254.169.254/a.bes').ok).toBe(false)
      expect(validateRemoteBrailleUrl('https://[::1]/a.bes').ok).toBe(false)
    })
  })
})
