// Aprovação do Launcher no site, contra a Edge Function de verdade.
// Precisa de: supabase functions serve launcher-api --env-file supabase/functions/.env --no-verify-jwt
import { expect, test } from '@playwright/test'
import { buildRequest, newKey } from '../../../../packages/launcher-api/test/client.ts'
import { createConfirmedUser } from './helpers/admin'
import { login } from './helpers/auth'

const api = process.env.LAUNCHER_API_URL ?? 'http://127.0.0.1:54321/functions/v1/launcher-api'

async function launcher(path: string, o: Parameters<typeof buildRequest>[1]) {
  const res = await fetch(await buildRequest(path, o, api))
  return { status: res.status, json: (await res.json()) as Record<string, any> }
}

test('o Launcher pede, a pessoa aprova no site e o Launcher entra', async ({ page }) => {
  const user = await createConfirmedUser('connect')
  const device = await newKey()
  const sk = await newKey()
  const start = await launcher('/v1/connect/start', { device, body: { deviceName: 'PC do teste', tpm: true, devicePublicKey: device.pub } })
  test.skip(start.status === 404 || start.status >= 500, 'Edge Function launcher-api não está rodando')
  expect(start.status).toBe(200)

  // Sem login, o link do Launcher leva ao login e volta para a aprovação.
  await page.goto(`/connect?code=${start.json.userCode}`)
  await expect(page).toHaveURL(/\/login\?next=/)
  await login(page, user.email, undefined, `/connect?code=${start.json.userCode}`)
  await expect(page.getByTestId('connect-device')).toHaveText('PC do teste')
  await page.getByRole('button', { name: 'Aprovar' }).click()
  await expect(page.getByRole('status')).toContainText('Volte ao Launcher')

  const poll = await launcher('/v1/connect/poll', {
    device,
    body: { deviceCode: start.json.deviceCode, devicePublicKey: device.pub, sessionPublicKey: sk.pub },
  })
  expect(poll.json.status).toBe('ok')
  const me = await launcher('/v1/me', { session: { access: poll.json.accessToken, key: sk } })
  expect(me.json.email).toBe(user.email)
})

test('código errado mostra erro e não aprova nada', async ({ page }) => {
  const user = await createConfirmedUser('connect-bad')
  await login(page, user.email, undefined, '/connect?code=BCDF-GHJK')
  await expect(page.getByRole('alert')).toContainText('Código inválido')
  await expect(page.getByRole('button', { name: 'Aprovar' })).toHaveCount(0)
})
