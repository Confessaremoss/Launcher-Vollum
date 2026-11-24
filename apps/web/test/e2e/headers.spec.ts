import { expect, test } from '@playwright/test'

test('headers de segurança e CSP com nonce', async ({ request, page }) => {
  const res = await request.get('/')
  const h = res.headers()
  const csp = h['content-security-policy'] ?? ''
  expect(csp).toMatch(/script-src 'self' 'nonce-[^']+'/)
  expect(csp).toContain("frame-ancestors 'none'")
  expect(csp).toContain('https://challenges.cloudflare.com')
  expect(csp.split(';').find((d) => d.trim().startsWith('script-src'))).not.toContain("'unsafe-inline'")
  expect(h['x-content-type-options']).toBe('nosniff')
  expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin')
  expect(h['x-powered-by']).toBeUndefined()
  if (process.env.E2E_PROD === '1') {
    expect(h['strict-transport-security']).toBe('max-age=63072000; includeSubDomains; preload')
  }

  // O nonce do header precisa chegar nos <script> do Next (senão a página quebra em produção).
  const nonce = /'nonce-([^']+)'/.exec(csp)?.[1]
  await page.goto('/')
  const html = await page.content()
  expect(nonce).toBeTruthy()
  const pageNonce = await page.locator('script[src*="/_next/"]').first().evaluate((el) => (el as HTMLScriptElement).nonce)
  expect(pageNonce.length).toBeGreaterThan(0)
  expect(html).not.toContain('sb_secret_')
})

test('sem source maps públicos', async ({ page, request }) => {
  test.skip(process.env.E2E_PROD !== '1', 'só faz sentido no build de produção')
  await page.goto('/')
  const src = await page.locator('script[src*="/_next/static/"]').first().getAttribute('src')
  expect(src).toBeTruthy()
  expect((await request.get(`${src}.map`)).status()).toBe(404)
})
