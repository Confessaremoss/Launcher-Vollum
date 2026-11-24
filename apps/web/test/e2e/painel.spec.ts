import { expect, test } from '@playwright/test'
import { submitAction } from './helpers/actions'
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

  const renameTo = async (name: string) => {
    await row.getByLabel('Renomear').fill(name)
    await submitAction(page, () => row.getByRole('button', { name: 'Renomear' }).click())
  }

  await renameTo('Estúdio')
  await expect(row.getByTestId('device-name')).toHaveText('Estúdio')

  await renameTo('x'.repeat(41))
  await expect(row.getByRole('alert')).toBeVisible()
  expect(await deviceName(mine)).toBe('Estúdio')

  // Formulário adulterado apontando para o dispositivo de outra pessoa (página recarregada: sem alerta antigo).
  await page.reload()
  await expect(row.getByRole('alert')).toHaveCount(0)
  await row.locator('input[name="deviceId"]').first().evaluate((el, id) => ((el as HTMLInputElement).value = id), theirs)
  await renameTo('roubado')
  await expect(row.getByRole('alert')).toBeVisible()
  expect(await deviceName(theirs)).toBe('PC do outro')

  await page.reload()
  const fresh = page.locator('section', { has: page.getByTestId(`device-${mine}`) })
  await submitAction(page, () => fresh.getByRole('button', { name: 'Revogar' }).click())
  await expect(fresh.getByTestId('device-revoked')).toBeVisible()
  await expect(fresh.getByRole('button', { name: 'Renomear' })).toHaveCount(0)
  const { data } = await admin.from('devices').select('revoked_at').eq('id', mine).single()
  expect(data?.revoked_at).toBeTruthy()
})
