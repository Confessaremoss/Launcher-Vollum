import { expect, test } from '@playwright/test'
import { createConfirmedUser, PASSWORD, uniqueEmail } from './helpers/admin'
import { confirmationLink } from './helpers/mailpit'

test('cadastro e confirmação por e-mail (o link só confirma no botão)', async ({ page, request }) => {
  const email = uniqueEmail('signup')
  await page.goto('/cadastro')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page.getByRole('status')).toContainText('enviamos um link')

  const link = await confirmationLink(email)
  // Um scanner de e-mail abrindo o link (GET) não consome o token.
  expect((await request.get(link)).status()).toBe(200)
  await page.goto(link)
  await page.getByRole('button', { name: 'Confirmar e-mail' }).click()
  await expect(page).toHaveURL(/\/conta-confirmada$/)
  await expect(page.getByTestId('confirmed')).toContainText('Launcher')
})

test('cadastro com e-mail já usado dá a mesma resposta', async ({ page }) => {
  const user = await createConfirmedUser('enum')
  await page.goto('/cadastro')
  await page.getByLabel('E-mail').fill(user.email)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page.getByRole('status')).toContainText('enviamos um link')
})

test('o site não tem área logada', async ({ request }) => {
  for (const path of ['/painel', '/login', '/mfa']) {
    expect((await request.get(path)).status(), path).toBe(404)
  }
})
