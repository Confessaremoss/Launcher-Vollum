import { expect, test } from '@playwright/test'
import { PASSWORD, uniqueEmail } from './helpers/admin'
import { login, logout } from './helpers/auth'
import { confirmationLink } from './helpers/mailpit'

test('cadastro, confirmação por e-mail, login e redirect seguro', async ({ page }) => {
  const email = uniqueEmail('signup')
  await page.goto('/cadastro')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha').fill(PASSWORD)
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page.getByRole('status')).toContainText('enviamos um link')

  await page.goto(await confirmationLink(email))
  // Abrir o link não consome o token (scanners de e-mail); só o botão confirma.
  await page.getByRole('button', { name: 'Confirmar e-mail' }).click()
  await expect(page).toHaveURL(/\/painel$/)
  await expect(page.getByTestId('plan')).toHaveText('FREE')

  await logout(page)
  await login(page, email, PASSWORD, '//evil.com')
  await expect(page).toHaveURL(/localhost:3000\/painel$/)
})

test('painel sem login manda para o login', async ({ page }) => {
  await page.goto('/painel/dispositivos')
  await expect(page).toHaveURL(/\/login\?next=%2Fpainel%2Fdispositivos/)
})
