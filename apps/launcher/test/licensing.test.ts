import { test } from 'node:test'
import assert from 'node:assert/strict'
import { balanceLabel, costLabel, gate, isPaid, type Tokens } from '../src/lib/licensing/tokens.ts'

const free = (balance: number): Tokens => ({ plan: 'free', unlimited: false, balance, allowance: 100, watermark: true })
const pro: Tokens = { plan: 'pro', unlimited: true, balance: null, allowance: null, watermark: false }

test('FREE: custo por ação, saldo insuficiente e recurso PRO', () => {
  assert.equal(costLabel(free(100), 'cloth'), '15 TOKENS')
  assert.equal(costLabel(free(100), 'handling'), '10 TOKENS')
  assert.equal(costLabel(free(100), 'weapon'), 'PRO')
  assert.equal(costLabel(free(100), 'vehicle'), 'PRO')
  assert.equal(costLabel(free(12), 'cloth'), 'TOKENS INSUFICIENTES (12/15)')
  assert.deepEqual(gate(free(12), 'cloth'), { ok: false, code: 'sem_tokens', have: 12, need: 15 })
  assert.equal(gate(free(100), 'vehicle_pro').ok, false)
  assert.equal(costLabel(free(0), 'raw'), '')
})

test('PRO: tudo liberado e ∞ no botão; custo do servidor tem prioridade e valor inválido é ignorado', () => {
  assert.equal(costLabel(pro, 'vehicle_pro'), '∞ PRO')
  assert.equal(gate(pro, 'vehicle_pro').ok, true)
  assert.equal(costLabel({ ...free(100), costs: { cloth: 30 } }, 'cloth'), '30 TOKENS')
  assert.equal(costLabel({ ...free(100), costs: { cloth: -5 } }, 'cloth'), '15 TOKENS')
  assert.equal(costLabel({ ...free(100), costs: { cloth: Number.NaN } }, 'cloth'), '15 TOKENS')
})

test('FREE sem key grátis ativada: nada que custe token passa', () => {
  const t: Tokens = { plan: 'free', unlimited: false, balance: 0, allowance: 0, watermark: true, needsKey: true }
  assert.deepEqual(gate(t, 'texture'), { ok: false, code: 'key_free_necessaria', have: 0, need: 10 })
  assert.equal(gate(t, 'raw').ok, true)
  assert.equal(costLabel(t, 'cloth'), '15 TOKENS · ATIVE A KEY GRÁTIS')
})

test('FREE com tokens ∞ (key ilimitada ou admin): exporta sem contar, mas recurso PRO segue bloqueado', () => {
  const t: Tokens = { plan: 'free', unlimited: true, balance: null, allowance: null, watermark: true }
  assert.equal(isPaid(t), false)
  assert.equal(gate(t, 'cloth').ok, true)
  assert.equal(costLabel(t, 'cloth'), '∞ TOKENS')
  assert.deepEqual(gate(t, 'vehicle_pro'), { ok: false, code: 'recurso_pro', have: 0, need: 0 })
  assert.equal(balanceLabel(t), '∞ TOKENS')
  assert.equal(balanceLabel(free(85)), '85 TOKENS')
  assert.equal(balanceLabel(pro), '∞ TOKENS')
})
