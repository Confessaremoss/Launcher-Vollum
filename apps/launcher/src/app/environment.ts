// Configuração local do ambiente, mostrada na barra de status do hub.
const GTA_KEY = 'vellum.gtaPath'

export const WORKSPACE_DIR = '%USERPROFILE%\\Downloads\\VELLUM'

export function getGtaPath(): string {
  try {
    return localStorage.getItem(GTA_KEY) ?? ''
  } catch {
    return ''
  }
}

export function setGtaPath(path: string): void {
  try {
    if (path.trim()) localStorage.setItem(GTA_KEY, path.trim())
    else localStorage.removeItem(GTA_KEY)
  } catch { /* ignora */ }
}

/** Aceita a pasta raiz do GTA V (precisa ter GTA5.exe nela, conferido quando o Explorer abrir). */
export function looksLikeGtaPath(path: string): boolean {
  return /^[a-zA-Z]:\\/.test(path.trim()) || path.trim().startsWith('/')
}
