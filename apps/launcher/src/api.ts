import { invoke } from '@tauri-apps/api/core'

export type Plan = 'free' | 'pro' | 'studio' | 'enterprise'
export type Me = { email: string; plan: Plan; addons: string[]; mfaEnabled: boolean; device: { id: string; name: string } }
export type Device = { id: string; name: string; tpm: boolean; createdAt: string; lastSeenAt: string | null; revoked: boolean; current: boolean }
export type License = {
  id: string
  plan: Plan
  status: 'pending' | 'available'
  durationDays: number | null
  expiresAt: string | null
  keyHint: string | null
  expired: boolean
  where: 'none' | 'this' | 'other'
}
export type ConnectStart = { userCode: string; expiresIn: number; interval: number; opened: boolean; verificationUri: string }
/** Ação de exportação: o custo em tokens (plano FREE) é decidido na API. */
import { gate, type ExportAction, type Tokens } from './lib/licensing/tokens'
import { textureSizeProblems, validateExport } from './core/export/integrity'
import { unzip } from './animator/export/zip'
import { UserError } from './messages'
export type { ExportAction, Tokens } from './lib/licensing/tokens'
export type TokenEntry = { action: string; cost: number; balanceAfter: number; createdAt: string }

/** PRO Shield (anti-dump): preferência do usuário; o núcleo Rust recusa sem plano pago. */
let shieldOn = (() => { try { return localStorage.getItem('vellum.shield') === '1' } catch { return false } })()
const shieldListeners = new Set<(on: boolean) => void>()
export const shieldEnabled = () => shieldOn
export function setShield(on: boolean) {
  shieldOn = on
  try { localStorage.setItem('vellum.shield', on ? '1' : '0') } catch { /* sem storage */ }
  for (const fn of shieldListeners) fn(on)
}
export function onShield(fn: (on: boolean) => void) { shieldListeners.add(fn); return () => { shieldListeners.delete(fn) } }

let tokenState: Tokens | null = null
const tokenListeners = new Set<(t: Tokens | null) => void>()
export const tokensNow = () => tokenState
export function onTokens(fn: (t: Tokens | null) => void) { tokenListeners.add(fn); return () => { tokenListeners.delete(fn) } }
/**
 * Antes de gerar o arquivo (e de rodar o sidecar): confere plano e saldo. Bloqueado abre o modal
 * de upgrade. É só para não fazer trabalho à toa; o núcleo Rust confere de novo no servidor.
 */
export async function canExport(action: ExportAction): Promise<boolean> {
  const g = gate(await refreshTokens(), action)
  if (!g.ok) window.dispatchEvent(new CustomEvent('vellum:upgrade', { detail: g.code }))
  return g.ok
}

export async function refreshTokens() {
  try { tokenState = await invoke<Tokens>('tokens') } catch { /* sem sessão: mantém o último */ }
  for (const fn of tokenListeners) fn(tokenState)
  return tokenState
}

export type BuildInfo = { siteUrl: string; testMode: boolean }
export type SitePage = '/painel' | '/painel/seguranca' | '/painel/dispositivos' | '/painel/licencas' | '/precos' | '/cadastro' | '/download'

/** Única ponte com o núcleo Rust. A interface nunca vê token, chave nem senha (a senha nem passa pelo Launcher). */
export type CatalogFileRef = { name: string; path: string }
/** Estrutura do .yft (sidecar): geometrias por LOD e filhos da física (colisões). */
export type VehicleInfo = { lods: Array<{ drawable: number; lod: string; models: number; geometries: number }>; physics: Array<{ child: number; bone: string; bound: string; materials: number[] }> }
export type CatalogEntry = { gender: string; slot: string; drawable: number; pack: string; source: 'gta' | 'dump'; ydd: CatalogFileRef; ytds: CatalogFileRef[] }
/** Peça a separar do .ydr da arma: nome da prévia + caixa (centro/tamanho, eixos do GTA) e vértices para achar a malha. */
export type PartRef = { name: string; center: [number, number, number]; size: [number, number, number]; verts: number }
/** Osso do esqueleto (transformação local ao pai, eixos do GTA). */
export type BoneXf = { tag: number; name: string; parent: number; t: [number, number, number]; q: [number, number, number, number]; s: [number, number, number] }
export type CwTexture = { name: string; width: number; height: number; format: string; levels: number; png: string | null; dds: string | null }
export type CatalogPage = { total: number; items: CatalogEntry[]; counts: Record<string, number> }

export const api = {
  sessionRestore: () => invoke<boolean>('session_restore'),
  buildInfo: () => invoke<BuildInfo>('build_info'),
  /** Entrar com E-mail + Key: a key fica presa a este PC na primeira entrada. */
  keyLogin: (email: string, key: string, mode?: 'register' | 'login', remember = true) => invoke<void>('key_login', { email, key, mode, remember }),
  connectStart: () => invoke<ConnectStart>('connect_start'),
  connectPoll: () => invoke<string>('connect_poll'),
  connectReopen: () => invoke<void>('connect_reopen'),
  connectCancel: () => invoke<void>('connect_cancel'),
  openSite: (page: SitePage) => invoke<void>('open_site', { page }),
  me: () => invoke<Me>('me'),
  devices: async () => (await invoke<{ devices: Device[] }>('devices')).devices,
  renameDevice: (deviceId: string, name: string) => invoke<void>('rename_device', { deviceId, name }),
  revokeDevice: (deviceId: string) => invoke<void>('revoke_device', { deviceId }),
  licenses: async () => (await invoke<{ licenses: License[] }>('licenses')).licenses,
  activateLicense: (licenseId: string) => invoke<void>('activate_license', { licenseId }),
  redeemKey: (key: string) => invoke<void>('redeem_key', { key }),
  /**
   * Salva a exportação em Downloads\\VELLUM e devolve o caminho. O núcleo Rust debita os tokens da
   * ação no servidor e, no plano FREE, aplica a marca d'água antes de gravar.
   */
  saveExport: async (fileName: string, bytes: Uint8Array, action: ExportAction) => {
    // Validação de integridade obrigatória: nada é gravado nem cobrado com pacote quebrado.
    const check = validateExport(fileName, bytes, action)
    if (check.errors.length) throw new UserError(`Exportação bloqueada: ${check.errors.slice(0, 6).join('; ')}${check.errors.length > 6 ? ` (+${check.errors.length - 6})` : ''}.`)
    // Avisos não bloqueiam: vão junto do caminho salvo, que todas as telas mostram.
    // Pre-flight das texturas: tamanho de cada textura dos .ytd do pacote (potência de 2, até 2048 px).
    check.warnings.push(...await texturePreflight(fileName, bytes))
    const warn = check.warnings.length ? ` · Atenção: ${check.warnings.join('; ')}` : ''
    const headers: Record<string, string> = { 'x-file-name': fileName, 'x-action': action }
    // PRO Shield não se aplica a packs (mescla de terceiros / pelúcias): o pacote sai como foi validado.
    if (shieldOn && action !== 'raw' && action !== 'project' && action !== 'weapon_pack' && action !== 'plush_pack') headers['x-shield'] = '1'
    try { return `${await invoke<string>('save_export', bytes, { headers })}${warn}` } catch (e) {
      const code = (e as { code?: unknown } | null)?.code
      if (code === 'sem_tokens' || code === 'recurso_pro') window.dispatchEvent(new CustomEvent('vellum:upgrade', { detail: code }))
      throw e
    } finally { void refreshTokens() }
  },
  tokens: () => invoke<Tokens>('tokens'),
  tokenHistory: async () => (await invoke<{ entries: TokenEntry[] }>('token_history')).entries,
  ydrToGlb: async (ydr: Uint8Array, ytd?: Uint8Array) => {
    const header = new Uint8Array(4)
    new DataView(header.buffer).setUint32(0, ydr.length, true)
    const body = ytd ? new Uint8Array(4 + ydr.length + ytd.length) : new Uint8Array(4 + ydr.length)
    body.set(header, 0)
    body.set(ydr, 4)
    if (ytd) body.set(ytd, 4 + ydr.length)
    const glb = await invoke<number[]>('ydr_to_glb', body)
    return new Uint8Array(glb)
  },
  buildYtd: async (textures: { name: string; png: Uint8Array }[]) => {
    const toB64 = (u: Uint8Array) => {
      let s = ''
      for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000))
      return btoa(s)
    }
    const payload = { textures: textures.map((t) => ({ name: t.name, png_base64: toB64(t.png) })) }
    const res = await invoke<{ ytd_base64: string }>('build_ytd', new TextEncoder().encode(JSON.stringify(payload)))
    const bin = atob(res.ytd_base64)
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
    return out
  },
  explorer: {
    listDir: (path: string) => invoke<Array<{ name: string; is_dir: boolean; size: number }>>('explorer_list_dir', { path }),
    readFile: async (path: string) => new Uint8Array(await invoke<ArrayBuffer>('explorer_read_file', { path })),
    loadKeys: (gtaDir: string) => invoke<boolean>('explorer_load_keys', { gtaDir }),
    hasKeys: () => invoke<boolean>('explorer_has_keys'),
    pickFolder: (title: string) => invoke<string | null>('pick_folder', { title }),
    gtaCheck: (path: string) => invoke<boolean>('gta_check', { path }),
    rpfOpen: (path: string) => invoke<Array<{ path: string; size: number }>>('explorer_rpf_open', { path }),
    rpfRead: async (path: string, inner: string) => new Uint8Array(await invoke<ArrayBuffer>('explorer_rpf_read', { path, inner })),
    scanCatalog: (gtaDir: string) => invoke<{ found: number; archives: number; errors: string[] }>('catalog_scan', { gtaDir }),
    queryCatalog: (gender: string, slot: string | null, q: string, offset: number, limit: number) =>
      invoke<CatalogPage>('catalog_query', { gender, slot, q, offset, limit }),
    addDump: (path: string) => invoke<number>('catalog_add_dump', { path }),
    thumbGet: async (key: string) => new Uint8Array(await invoke<ArrayBuffer>('thumb_get', { key })),
    thumbPut: (key: string, png: Uint8Array) => invoke<void>('thumb_put', png, { headers: { 'x-key': key } }),
    catalogDir: () => invoke<string>('explorer_catalog_dir'),
    openForEdit: (name: string, png: Uint8Array) => invoke<string>('edit_texture_open', png, { headers: { 'x-file-name': name } }),
    modified: (path: string) => invoke<number>('file_modified', { path }),
    ytdInfo: (ytd: Uint8Array) => invoke<Array<{ name: string; width: number; height: number; format: string; levels: number }>>('ytd_info', ytd),
    ytdTexture: async (ytd: Uint8Array, index: number, format: 'png' | 'dds') =>
      new Uint8Array(await invoke<ArrayBuffer>('ytd_texture', ytd, { headers: { 'x-index': String(index), 'x-format': format } })),
  },
  /** Leitor do GTA pelo sidecar vellum-cw (CodeWalker.Core). */
  cw: {
    model: async (bytes: Uint8Array, ext: 'ydd' | 'ydr' | 'yft' = 'ydd') => new Uint8Array(await invoke<ArrayBuffer>('cw_model', bytes, { headers: { 'x-ext': ext } })),
    textures: (ytd: Uint8Array) => invoke<CwTexture[]>('cw_textures', ytd),
    /** Troca uma textura do .ytd; rgba no tamanho original da textura. */
    ytdReplace: async (ytd: Uint8Array, name: string, rgba: Uint8Array) => {
      const body = new Uint8Array(4 + ytd.length + rgba.length)
      new DataView(body.buffer).setUint32(0, ytd.length, true)
      body.set(ytd, 4)
      body.set(rgba, 4 + ytd.length)
      return new Uint8Array(await invoke<ArrayBuffer>('cw_ytd_replace', body, { headers: { 'x-name': name } }))
    },
    vehicleInfo: (yft: Uint8Array) => invoke<VehicleInfo>('cw_vehicle_info', yft),
    /** Com `hi`, edita o _hi.yft usando o .yft principal como referência (mesmas remoções e vidros). */
    vehicleEdit: async (yft: Uint8Array, args: { remove: string[]; glass: Array<{ child: number; material: number }>}, hi?: Uint8Array) => {
      if (!hi) return new Uint8Array(await invoke<ArrayBuffer>('cw_vehicle_edit', yft, { headers: { 'x-args': JSON.stringify(args) } }))
      const body = new Uint8Array(4 + yft.length + hi.length)
      new DataView(body.buffer).setUint32(0, yft.length, true)
      body.set(yft, 4)
      body.set(hi, 4 + yft.length)
      return new Uint8Array(await invoke<ArrayBuffer>('cw_vehicle_edit', body, { headers: { 'x-args': JSON.stringify(args), 'x-ref': '1' } }))
    },
    /** .obj → .ydr de pelúcia (PRO). textures: material → nome da textura no .ytd. */
    objYdr: async (obj: string, name: string, args: { textures: Record<string, string>; skip: string[]; yUp: boolean; scale: number; pivot?: [number, number, number]; rot?: [number, number, number] }) => {
      const json = new TextEncoder().encode(JSON.stringify(args))
      const text = new TextEncoder().encode(obj)
      const body = new Uint8Array(4 + json.length + text.length)
      new DataView(body.buffer).setUint32(0, json.length, true)
      body.set(json, 4)
      body.set(text, 4 + json.length)
      return new Uint8Array(await invoke<ArrayBuffer>('cw_obj_ydr', body, { headers: { 'x-name': name } }))
    },
    /** .ytyp de uma pelúcia (PRO; o núcleo confere o plano no servidor). */
    ytyp: async (ydr: Uint8Array, name: string, clip: boolean, tex?: string) =>
      new Uint8Array(await invoke<ArrayBuffer>('cw_ytyp', ydr, { headers: { 'x-name': name, 'x-clip': clip ? '1' : '0', ...(tex ? { 'x-tex': tex } : {}) } })),
    /** Ossos do .ydr (pré-voo do export de arma). */
    ydrBones: (ydr: Uint8Array) => invoke<{ ok: boolean; skeleton: boolean; bones: string[]; xf?: BoneXf[]; geometries: number }>('cw_ydr_bones', ydr),
    /** Partes animadas: keep = só as malhas (o .ydr da parte); !keep = a arma sem elas. */
    ydrParts: async (ydr: Uint8Array, parts: PartRef[], keep: boolean) => {
      const json = new TextEncoder().encode(JSON.stringify({ parts, keep }))
      const body = new Uint8Array(4 + json.length + ydr.length)
      new DataView(body.buffer).setUint32(0, json.length, true)
      body.set(json, 4)
      body.set(ydr, 4 + json.length)
      return new Uint8Array(await invoke<ArrayBuffer>('cw_ydr_parts', body))
    },
    /** Bloco CWeaponInfo da arma base, lido do weapons.meta da instalação do GTA do usuário. */
    weaponInfo: (gtaDir: string, name: string) => invoke<{ ok: boolean; xml: string; source: string }>('cw_weapon_info', { gtaDir, name }),
    ymt: async (dlc: string, components: Array<{ comp: number; drawables: Array<{ textures: number }> }>) =>
      new Uint8Array(await invoke<ArrayBuffer>('cw_ymt', { dlc, components })),
  },
  openWorkspace: () => invoke<string>('open_workspace'),
  logout: () => invoke<void>('logout'),
}

/** Lê o tamanho de cada textura dos .ytd (leitor nativo) e devolve os avisos. Falha de leitura não bloqueia aqui: o validador já barrou .ytd corrompido. */
async function texturePreflight(fileName: string, bytes: Uint8Array): Promise<string[]> {
  const ytds: Array<[string, Uint8Array]> = []
  if (/\.ytd$/i.test(fileName)) ytds.push([fileName, bytes])
  else if (/\.zip$/i.test(fileName)) {
    try { for (const [p, b] of unzip(bytes)) if (/\.ytd$/i.test(p)) ytds.push([p.split('/').pop()!, b]) } catch { return [] }
  }
  const out: string[] = []
  for (const [name, b] of ytds.slice(0, 40)) {
    const list = await api.explorer.ytdInfo(b).catch(() => [])
    for (const t of list) out.push(...textureSizeProblems(`${name} › ${t.name}`, t.width, t.height))
  }
  return out.length > 6 ? [...out.slice(0, 6), `+${out.length - 6} aviso(s) de textura`] : out
}
