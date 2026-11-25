import { test } from 'node:test'
import assert from 'node:assert/strict'
import { loopbackCallback } from '../../src/lib/connect/loopback.ts'

test('só aceita o callback do Launcher no próprio PC', () => {
  assert.equal(loopbackCallback('http://127.0.0.1:51234/callback?token=vlc_abcdefghijklmnopqrstu'), 'http://127.0.0.1:51234/callback?token=vlc_abcdefghijklmnopqrstu')
  for (const bad of [
    'http://localhost:51234/callback?token=vlc_abcdefghijklmnopqrstu',
    'https://127.0.0.1:51234/callback?token=vlc_abcdefghijklmnopqrstu',
    'http://127.0.0.1.evil.com:51234/callback?token=vlc_abcdefghijklmnopqrstu',
    'http://127.0.0.1:80/callback?token=vlc_abcdefghijklmnopqrstu',
    'http://127.0.0.1:51234/outra?token=vlc_abcdefghijklmnopqrstu',
    'http://127.0.0.1:51234/callback?token=x',
    'http://user@127.0.0.1:51234/callback?token=vlc_abcdefghijklmnopqrstu',
    'javascript:alert(1)',
    undefined,
  ]) {
    assert.equal(loopbackCallback(bad), null, String(bad))
  }
})
