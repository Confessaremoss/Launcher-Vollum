import { canonicalRequest, SIGNING, sha256Hex, toBase64Url } from '@vellum/contracts'

export type Key = { pub: string; priv: CryptoKey }

export async function newKey(): Promise<Key> {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))
  return { pub: toBase64Url(raw), priv: kp.privateKey }
}

export async function signWith(key: Key, msg: string): Promise<string> {
  return toBase64Url(new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key.priv, new TextEncoder().encode(msg))))
}

let n = 0
export type CallOpts = {
  method?: string
  body?: unknown
  device?: Key
  session?: { access: string; key: Key }
  timestamp?: number
  nonce?: string
  ip?: string
  tamperBody?: boolean
}

/** Monta a requisição exatamente como o Launcher (núcleo Rust) monta. */
export async function buildRequest(path: string, o: CallOpts = {}, base = 'https://api.vellum.test'): Promise<Request> {
  const method = o.method ?? (o.body === undefined ? 'GET' : 'POST')
  const body = o.body === undefined ? '' : JSON.stringify(o.body)
  const timestamp = o.timestamp ?? Math.floor(Date.now() / 1000)
  const nonce = o.nonce ?? `nonce-${++n}-${Math.random().toString(36).slice(2)}`
  const msg = canonicalRequest({ method, path, timestamp, nonce, bodySha256: await sha256Hex(body) })
  const headers: Record<string, string> = { [SIGNING.timestamp]: String(timestamp), [SIGNING.nonce]: nonce }
  if (body) headers['content-type'] = 'application/json'
  if (o.device) headers[SIGNING.deviceSignature] = await signWith(o.device, msg)
  if (o.session) {
    headers.authorization = `Bearer ${o.session.access}`
    headers[SIGNING.sessionSignature] = await signWith(o.session.key, msg)
  }
  const sent = o.tamperBody ? body.replace('}', ',"x":1}') : body
  return new Request(`${base}${path}`, { method, headers, body: method === 'GET' ? undefined : sent })
}
