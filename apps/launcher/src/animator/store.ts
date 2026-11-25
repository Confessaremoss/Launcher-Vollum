// Projeto aberto no Gun Animator, compartilhado com as outras abas (ex.: Meta & Inventory).
import { newProject, type Project } from './types'

let current: Project = newProject()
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
