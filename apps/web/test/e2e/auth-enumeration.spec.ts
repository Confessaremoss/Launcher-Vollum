import { expect, test, type Page } from '@playwright/test'
import { submitAction } from './helpers/actions'
import { createConfirmedUser, PASSWORD, uniqueEmail } from './helpers/admin'

async function tryLogin(page: Page, email: string, password: string) {
  await page.goto('/login')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(password)
  const res = await submitAction(page, () => page.getByRole('button', { name: 'Entrar' }).click())
  await expect(page.locator('#conteudo').getByRole('alert')).toBeVisible()
  return { status: res.status(), text: await page.locator('#conteudo').getByRole('alert').textContent() }
}

test('login não revela se o e-mail existe (mesmo texto e mesmo status)', async ({ page }) => {
  const user = await createConfirmedUser('enum')
  const unknown = await tryLogin(page, uniqueEmail('ninguem'), PASSWORD)
  const wrong = await tryLogin(page, user.email, 'Senha-Errada-999')
  expect(unknown.text).toBeTruthy()
  expect(wrong).toEqual(unknown)
})

test('cadastro com e-mail já usado dá a mesma resposta', async ({ page }) => {
  const user = await createConfirmedUser('enum2')
  await page.goto('/cadastro')
  await page.getByLabel('E-mail').fill(user.email)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page.getByRole('status')).toContainText('enviamos um link')
})
