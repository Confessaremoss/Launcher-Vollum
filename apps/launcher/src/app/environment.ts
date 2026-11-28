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

const SKIP_KEY = 'vellum.gtaSetupSkipped'

/** O usuário escolheu "configurar depois" na tela de setup. */
export function gtaSetupSkipped(): boolean {
  try { return localStorage.getItem(SKIP_KEY) === '1' } catch { return false }
}
export function skipGtaSetup(): void {
  try { localStorage.setItem(SKIP_KEY, '1') } catch { /* ignora */ }
}
