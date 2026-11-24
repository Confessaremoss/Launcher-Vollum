import { expect, test } from '@playwright/test'
import { createConfirmedUser, PASSWORD, uniqueEmail } from './helpers/admin'
import { login } from './helpers/auth'

test('login não revela se o e-mail existe', async ({ page }) => {
  const user = await createConfirmedUser('enum')
  await login(page, uniqueEmail('ninguem'), PASSWORD)
  const unknown = await page.getByRole('alert').textContent()
  await login(page, user.email, 'Senha-Errada-999')
  const wrong = await page.getByRole('alert').textContent()
  expect(unknown).toBeTruthy()
  expect(wrong).toBe(unknown)
})

test('cadastro com e-mail já usado dá a mesma resposta', async ({ page }) => {
  const user = await createConfirmedUser('enum2')
  await page.goto('/cadastro')
  await page.getByLabel('E-mail').fill(user.email)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page.getByRole('status')).toContainText('enviamos um link')
})
