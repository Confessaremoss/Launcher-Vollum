import { test } from 'node:test'
import assert from 'node:assert/strict'
import { afterPoll, afterPollError, formatCountdown } from '../src/connect.ts'

test('resposta do poll decide o próximo passo da tela de login', () => {
  assert.deepEqual(afterPoll('pending'), { kind: 'wait' })
  assert.deepEqual(afterPoll('ok'), { kind: 'done' })
  assert.deepEqual(afterPoll('denied'), { kind: 'stop', message: 'Conexão recusada no navegador.' })
  assert.deepEqual(afterPoll('expired'), { kind: 'stop', message: 'O código venceu. Gere um novo.' })
  assert.deepEqual(afterPoll('device_reset'), { kind: 'restart', message: 'Este PC tinha sido revogado. Geramos uma chave nova: aprove o novo código.' })
  assert.deepEqual(afterPoll('qualquer_coisa'), { kind: 'stop', message: 'Resposta inesperada do servidor.' })
})

test('contagem regressiva do código', () => {
  assert.equal(formatCountdown(600), '10:00')
  assert.equal(formatCountdown(61), '1:01')
  assert.equal(formatCountdown(0), '0:00')
  assert.equal(formatCountdown(-5), '0:00')
})

test('erro passageiro (rede, servidor fora) continua tentando; erro definitivo para', () => {
  assert.equal(afterPollError({ status: 0, code: 'rede' }), 'retry')
  assert.equal(afterPollError({ status: 502, code: 'erro_desconhecido' }), 'retry')
  assert.equal(afterPollError({ status: 500, code: 'erro_interno' }), 'retry')
  assert.equal(afterPollError({ status: 429, code: 'muitas_tentativas' }), 'retry')
  assert.equal(afterPollError({ status: 401, code: 'codigo_invalido' }), 'stop')
  assert.equal(afterPollError({ status: 0, code: 'sem_conexao_pendente' }), 'stop')
  assert.equal(afterPollError({ status: 0, code: 'chave_dispositivo' }), 'stop')
  assert.equal(afterPollError('lixo'), 'stop')
})
