import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MfaCodeInput, MfaEnrollConfirmInput, SignInInput, SignUpInput } from '../src/auth.ts'
import { DeviceIdInput, DeviceRenameInput } from '../src/devices.ts'

test('cadastro exige senha de 10 a 128 caracteres e e-mail válido', () => {
  assert.equal(SignUpInput.safeParse({ email: 'a@b.co', password: '123456789' }).success, false)
  assert.equal(SignUpInput.safeParse({ email: 'a@b.co', password: 'x'.repeat(129) }).success, false)
  assert.equal(SignUpInput.safeParse({ email: 'nao-e-email', password: 'Senha12345' }).success, false)
  assert.equal(SignUpInput.safeParse({ email: 'a@b.co', password: 'Senha12345' }).success, true)
})
test('e-mail é normalizado (trim e minúsculas)', () => {
  const r = SignInInput.parse({ email: '  Gabriel@Exemplo.COM ', password: 'x' })
  assert.equal(r.email, 'gabriel@exemplo.com')
})
test('login exige senha não vazia', () => {
  assert.equal(SignInInput.safeParse({ email: 'a@b.co', password: '' }).success, false)
})
test('código MFA tem exatamente 6 dígitos', () => {
  assert.equal(MfaCodeInput.safeParse({ code: '12345a' }).success, false)
  assert.equal(MfaCodeInput.safeParse({ code: '1234567' }).success, false)
  assert.equal(MfaCodeInput.safeParse({ code: '012345' }).success, true)
})
test('renomear dispositivo: uuid e nome de 1 a 40 caracteres', () => {
  const id = crypto.randomUUID()
  assert.equal(DeviceRenameInput.safeParse({ deviceId: id, name: 'x'.repeat(41) }).success, false)
  assert.equal(DeviceRenameInput.safeParse({ deviceId: id, name: '   ' }).success, false)
  assert.equal(DeviceRenameInput.safeParse({ deviceId: 'nao-uuid', name: 'PC' }).success, false)
  assert.equal(DeviceRenameInput.parse({ deviceId: id, name: '  Estúdio ' }).name, 'Estúdio')
  assert.equal(DeviceIdInput.safeParse({ deviceId: id }).success, true)
})

test('confirmação de MFA exige factorId uuid e código de 6 dígitos', () => {
  assert.equal(MfaEnrollConfirmInput.safeParse({ factorId: 'x', code: '123456' }).success, false)
  assert.equal(MfaEnrollConfirmInput.safeParse({ factorId: crypto.randomUUID(), code: '123456' }).success, true)
})

test('senha do cadastro segue a regra do Supabase: minúscula, maiúscula e dígito', () => {
  assert.equal(SignUpInput.safeParse({ email: 'a@b.co', password: 'senhafraca12' }).success, false)
  assert.equal(SignUpInput.safeParse({ email: 'a@b.co', password: 'SENHAFRACA12' }).success, false)
  assert.equal(SignUpInput.safeParse({ email: 'a@b.co', password: 'SenhaSemDigito' }).success, false)
})
