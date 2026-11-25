import { expect, test } from '@playwright/test'
import { captureAction } from './helpers/actions'
import { addDevice, createConfirmedUser, deviceName } from './helpers/admin'
import { login, logout } from './helpers/auth'
import { freshTotp } from './helpers/totp'

test('com MFA ativo, senha sozinha não abre o painel nem executa ações', async ({ page }) => {
  const user = await createConfirmedUser('mfa')
  const deviceId = await addDevice(user.id, 'PC MFA')

  // Ativa o MFA (a sessão vira aal2).
  await login(page, user.email)
  await expect(page).toHaveURL(/\/painel$/)
  await page.goto('/painel/seguranca')
  await page.getByRole('button', { name: 'Ativar verificação em duas etapas' }).click()
  const secret = (await page.getByTestId('mfa-secret').textContent())?.trim() ?? ''
  expect(secret.length).toBeGreaterThan(10)
  await page.getByLabel('Código de 6 dígitos do autenticador').fill(await freshTotp(secret))
  await page.getByRole('button', { name: 'Verificar' }).click()
  await expect(page.getByText('Ativa', { exact: true })).toBeVisible()

  // Em aal2: grava a requisição crua de "renomear para Estúdio" e depois volta o nome.
  await page.goto('/painel/dispositivos')
  const row = page.locator('section', { has: page.getByTestId(`device-${deviceId}`) })
  await row.getByLabel('Renomear').fill('Estúdio')
  const replay = await captureAction(page, () => row.getByRole('button', { name: 'Renomear' }).click())
  expect(await deviceName(deviceId)).toBe('Estúdio')
  await row.getByLabel('Renomear').fill('PC MFA')
  await captureAction(page, () => row.getByRole('button', { name: 'Renomear' }).click())
  expect(await deviceName(deviceId)).toBe('PC MFA')
  await logout(page)

  // Só a senha: sessão aal1.
  await login(page, user.email)
  await expect(page).toHaveURL(/\/mfa/)

  // A página do painel responde com redirect, sem renderizar dados.
  const direct = await page.request.get('/painel/dispositivos', { maxRedirects: 0 })
  expect([303, 307, 308]).toContain(direct.status())
  expect(direct.headers()['location']).toMatch(/\/mfa\?next=%2Fpainel%2Fdispositivos/)
  const body = await direct.text()
  expect(body).not.toContain(user.email)
  expect(body).not.toContain('PC MFA')

  // Reenvio da server action gravada, agora na sessão aal1: nada muda no banco.
  await page.request.post(replay.url, { headers: replay.headers, data: replay.body, maxRedirects: 0 })
  expect(await deviceName(deviceId)).toBe('PC MFA')

  // Com o código, o painel abre no destino original.
  await page.getByLabel('Código de 6 dígitos do autenticador').fill(await freshTotp(secret))
  await page.getByRole('button', { name: 'Verificar' }).click()
  await expect(page).toHaveURL(/\/painel$/)
  await page.goto('/painel/dispositivos')
  await expect(page.getByTestId('device-name')).toHaveText('PC MFA')
})

test('painel sem login volta ao destino original depois do login', async ({ page }) => {
  const user = await createConfirmedUser('next')
  await page.goto('/painel/dispositivos')
  await expect(page).toHaveURL(/\/login\?next=%2Fpainel%2Fdispositivos/)
  await page.getByLabel('E-mail').fill(user.email)
  await page.getByLabel('Senha').fill('Senha-Teste-12345')
  await page.getByRole('button', { name: 'Entrar' }).click()
  await expect(page).toHaveURL(/\/painel\/dispositivos$/)
})
