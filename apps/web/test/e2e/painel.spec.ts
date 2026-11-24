import { expect, test } from '@playwright/test'
import { addDevice, admin, createConfirmedUser, deviceName, grant } from './helpers/admin'
import { login } from './helpers/auth'

test('plano reflete as concessões e ignora as vencidas', async ({ page }) => {
  const user = await createConfirmedUser('plano')
  await login(page, user.email)
  await expect(page.getByTestId('plan')).toHaveText('FREE')

  await grant(user.email, 'pro')
  await page.reload()
  await expect(page.getByTestId('plan')).toHaveText('PRO')

  await grant(user.email, 'studio', 0) // vence no ato
  await page.reload()
  await expect(page.getByTestId('plan')).toHaveText('PRO')

  await page.goto('/painel/conta')
  await expect(page.getByTestId('email')).toHaveText(user.email)
  await expect(page.getByTestId('mfa-status')).toHaveText('Desativada')
})

test('renomear e revogar dispositivo; nome inválido e dispositivo alheio não mudam nada', async ({ page }) => {
  const user = await createConfirmedUser('disp')
  const other = await createConfirmedUser('outro')
  const mine = await addDevice(user.id, 'PC principal')
  const theirs = await addDevice(other.id, 'PC do outro')

  await login(page, user.email, undefined, '/painel/dispositivos')
  const row = page.locator('section', { has: page.getByTestId(`device-${mine}`) })

  await row.getByLabel('Renomear').fill('Estúdio')
  await row.getByRole('button', { name: 'Renomear' }).click()
  await expect(row.getByTestId('device-name')).toHaveText('Estúdio')

  await row.getByLabel('Renomear').fill('x'.repeat(41))
  await row.getByRole('button', { name: 'Renomear' }).click()
  await expect(row.getByRole('alert')).toBeVisible()
  expect(await deviceName(mine)).toBe('Estúdio')

  // Formulário adulterado apontando para o dispositivo de outra pessoa.
  await row.locator('input[name="deviceId"]').first().evaluate((el, id) => ((el as HTMLInputElement).value = id), theirs)
  await row.getByLabel('Renomear').fill('roubado')
  await row.getByRole('button', { name: 'Renomear' }).click()
  await expect(row.getByRole('alert')).toBeVisible()
  expect(await deviceName(theirs)).toBe('PC do outro')

  await page.reload()
  const fresh = page.locator('section', { has: page.getByTestId(`device-${mine}`) })
  await fresh.getByRole('button', { name: 'Revogar' }).click()
  await expect(fresh.getByTestId('device-revoked')).toBeVisible()
  await expect(fresh.getByRole('button', { name: 'Renomear' })).toHaveCount(0)
  const { data } = await admin.from('devices').select('revoked_at').eq('id', mine).single()
  expect(data?.revoked_at).toBeTruthy()
})
