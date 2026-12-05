/**
 * i18n do launcher. As chaves são o texto-fonte da UI; cada `locales/<id>.json` mapeia chave → texto.
 * Padrão: inglês. Ordem de busca: idioma escolhido → en → o próprio texto-fonte.
 * O idioma fica no localStorage; trocar recarrega a janela (a sessão volta sozinha), assim textos
 * calculados no carregamento dos módulos também saem no idioma novo.
 */
export type Locale = 'en' | 'pt' | 'es'
export const LOCALES: ReadonlyArray<{ id: Locale; label: string; name: string }> = [
  { id: 'en', label: 'EN', name: 'English' },
  { id: 'pt', label: 'PT', name: 'Português' },
  { id: 'es', label: 'ES', name: 'Español' },
]
export const DEFAULT_LOCALE: Locale = 'en'
const STORAGE_KEY = 'vellum.locale'

type Dict = Readonly<Record<string, string>>
const dicts: Partial<Record<Locale, Dict>> = {}

const isLocale = (v: unknown): v is Locale => v === 'en' || v === 'pt' || v === 'es'

export function storedLocale(): Locale {
  try { const v = localStorage.getItem(STORAGE_KEY); if (isLocale(v)) return v } catch { /* sem storage */ }
  return DEFAULT_LOCALE
}

let current: Locale = storedLocale()

export function registerLocale(id: Locale, dict: Dict): void { dicts[id] = dict }
export function getLocale(): Locale { return current }

/** Texto traduzido para o idioma atual, com fallback para o inglês e depois para o texto-fonte. */
export function tr(text: string): string {
  return dicts[current]?.[text] ?? dicts[DEFAULT_LOCALE]?.[text] ?? text
}

/** Só para testes: troca o idioma sem tocar storage nem recarregar. */
export function useLocaleForTest(id: Locale): void { current = id }

export function setLocale(id: Locale): void {
  if (!isLocale(id) || id === current) return
  try { localStorage.setItem(STORAGE_KEY, id) } catch { /* sem storage: vale só nesta janela */ }
  current = id
  if (typeof location !== 'undefined') location.reload()
}
