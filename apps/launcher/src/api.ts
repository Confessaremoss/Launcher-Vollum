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
export type BuildInfo = { siteUrl: string; testMode: boolean }
export type SitePage = '/painel' | '/painel/seguranca' | '/painel/dispositivos' | '/painel/licencas' | '/precos' | '/cadastro' | '/download'

/** Única ponte com o núcleo Rust. A interface nunca vê token, chave nem senha (a senha nem passa pelo Launcher). */
export type CatalogFileRef = { name: string; path: string }
/** Estrutura do .yft (sidecar): geometrias por LOD e filhos da física (colisões). */
export type VehicleInfo = { lods: Array<{ drawable: number; lod: string; models: number; geometries: number }>; physics: Array<{ child: number; bone: string; bound: string; materials: number[] }> }
export type CatalogEntry = { gender: string; slot: string; drawable: number; pack: string; source: 'gta' | 'dump'; ydd: CatalogFileRef; ytds: CatalogFileRef[] }
export type CwTexture = { name: string; width: number; height: number; format: string; levels: number; png: string | null; dds: string | null }
export type CatalogPage = { total: number; items: CatalogEntry[]; counts: Record<string, number> }

export const api = {
  sessionRestore: () => invoke<boolean>('session_restore'),
  buildInfo: () => invoke<BuildInfo>('build_info'),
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
  /** Salva o ZIP exportado em Downloads\\VELLUM e devolve o caminho. */
  saveExport: (fileName: string, bytes: Uint8Array) => invoke<string>('save_export', bytes, { headers: { 'x-file-name': fileName } }),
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
    vehicleEdit: async (yft: Uint8Array, args: { remove: string[]; glass: Array<{ child: number; material: number }> }) =>
      new Uint8Array(await invoke<ArrayBuffer>('cw_vehicle_edit', yft, { headers: { 'x-args': JSON.stringify(args) } })),
    ymt: async (dlc: string, components: Array<{ comp: number; drawables: Array<{ textures: number }> }>) =>
      new Uint8Array(await invoke<ArrayBuffer>('cw_ymt', { dlc, components })),
  },
  openWorkspace: () => invoke<string>('open_workspace'),
  logout: () => invoke<void>('logout'),
}
