// Projeto aberto no Gun Animator, compartilhado com as outras abas (ex.: Meta & Inventory).
import { newProject, type Project } from './types'

let current: Project = newProject()
let model: { name: string; buffer: ArrayBuffer } | null = null
const modelListeners = new Set<() => void>()

/** Bytes dos arquivos .ydr/.ytd de cada anexo (não vão para o arquivo de projeto). */
export const attachmentFiles = new Map<string, Array<{ name: string; data: Uint8Array }>>()

/** Objeto 3D de cada efeito de imagens: glb para a prévia e o .ydr original (vai para o stream/). */
export const effectModels = new Map<string, { name: string; glb: ArrayBuffer; ydr: Uint8Array | null }>()

/** PNG próprio de cada efeito de imagens (vale para todas as abas que mostram a arma). */
export const effectImages = new Map<string, HTMLImageElement>()

/** Último modelo aberto (o Texture Lab abre o mesmo). */
export const modelStore = {
  get: () => model,
  set: (m: { name: string; buffer: ArrayBuffer }) => {
    model = m
    for (const l of modelListeners) l()
  },
  subscribe: (l: () => void) => {
    modelListeners.add(l)
    return () => modelListeners.delete(l)
  },
}
const listeners = new Set<() => void>()

export const projectStore = {
  get: () => current,
  set: (p: Project) => {
    current = p
    for (const l of listeners) l()
  },
  subscribe: (l: () => void) => {
    listeners.add(l)
    return () => listeners.delete(l)
  },
}
