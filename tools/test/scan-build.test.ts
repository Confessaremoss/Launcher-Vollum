import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scanDir } from '../scan-build.mjs'

const fixture = (name: string) => new URL(`./fixtures/${name}/`, import.meta.url).pathname

test('artefato limpo não gera achados', async () => {
  assert.deepEqual(await scanDir(fixture('limpo')), [])
})

test('artefato sujo gera um achado por regra', async () => {
  const findings = await scanDir(fixture('sujo'))
  assert.deepEqual(
    findings.map((f) => f.rule).sort(),
    ['jwt', 'premium_marker', 'private_key', 'sb_secret', 'source_map', 'stripe_live'],
  )
  assert.ok(findings.every((f) => f.file.length > 0))
})

test('diretório inexistente é erro, não "limpo"', async () => {
  await assert.rejects(scanDir(fixture('nao-existe')))
})
