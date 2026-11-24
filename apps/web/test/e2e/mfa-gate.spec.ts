import { expect, test } from '@playwright/test'
import { addDevice, createConfirmedUser, deviceName } from './helpers/admin'
import { login, logout } from './helpers/auth'
import { freshTotp } from './helpers/totp'

test('com MFA ativo, senha sozinha não abre o painel', async ({ page }) => {
  const user = await createConfirmedUser('mfa')
  const deviceId = await addDevice(user.id, 'PC MFA')

  await login(page, user.email)
  await expect(page).toHaveURL(/\/painel$/)
  await page.goto('/painel/seguranca')
  await page.getByRole('button', { name: 'Ativar verificação em duas etapas' }).click()
  const secret = (await page.getByTestId('mfa-secret').textContent())?.trim() ?? ''
  expect(secret.length).toBeGreaterThan(10)
  await page.getByLabel('Código de 6 dígitos do autenticador').fill(await freshTotp(secret))
  await page.getByRole('button', { name: 'Verificar' }).click()
  await expect(page.getByText('Ativa', { exact: true })).toBeVisible()
  await logout(page)

  // Só a senha: sessão aal1.
  await login(page, user.email)
  await expect(page).toHaveURL(/\/mfa/)
  const res = await page.goto('/painel/dispositivos')
  await expect(page).toHaveURL(/\/mfa\?next=/)
  expect(await res?.text()).not.toContain(user.email)
  expect(await page.content()).not.toContain('PC MFA')

  // A sessão aal1 também não altera nada direto no banco (RLS exige aal2; coberto em 07_mfa.test.sql).
  expect(await deviceName(deviceId)).toBe('PC MFA')

  await page.getByLabel('Código de 6 dígitos do autenticador').fill(await freshTotp(secret))
  await page.getByRole('button', { name: 'Verificar' }).click()
  await expect(page).toHaveURL(/\/painel\/dispositivos$/)
  await expect(page.getByTestId('device-name')).toHaveText('PC MFA')
})
