import type { Page, Response } from '@playwright/test'

const isAction = (r: Response) => r.request().method() === 'POST' && Boolean(r.request().headers()['next-action'])

/** Executa o clique e espera a resposta da server action que ele dispara. */
export async function submitAction(page: Page, click: () => Promise<void>): Promise<Response> {
  const [res] = await Promise.all([page.waitForResponse(isAction), click()])
  return res
}

export type CapturedAction = { url: string; headers: Record<string, string>; body: Buffer }

/** Executa o clique e guarda a requisição crua da server action (para reenviar depois, em outra sessão). */
export async function captureAction(page: Page, click: () => Promise<void>): Promise<CapturedAction> {
  const res = await submitAction(page, click)
  const req = res.request()
  const headers = await req.allHeaders()
  const keep = ['next-action', 'content-type', 'next-router-state-tree', 'accept']
  return {
    url: req.url(),
    headers: Object.fromEntries(Object.entries(headers).filter(([k]) => keep.includes(k))),
    body: req.postDataBuffer() ?? Buffer.alloc(0),
  }
}
