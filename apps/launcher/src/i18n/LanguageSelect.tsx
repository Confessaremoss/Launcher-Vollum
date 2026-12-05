import { getLocale, LOCALES, setLocale, type Locale } from './index'

/** Seletor EN/PT/ES. Trocar grava no PC e recarrega a janela; a sessão é restaurada sozinha. */
export function LanguageSelect({ className = '', full = false }: { className?: string; full?: boolean }) {
  return (
    <select
      aria-label="Language"
      title="Language / Idioma"
      value={getLocale()}
      onChange={(e) => setLocale(e.target.value as Locale)}
      className={`vl-cut-sm h-7 cursor-pointer border border-line bg-ink-900 px-2 font-mono text-[11px] text-sand outline-none hover:border-sand/40 focus-visible:border-sand ${className}`}
    >
      {LOCALES.map((l) => <option key={l.id} value={l.id}>{full ? l.name : l.label}</option>)}
    </select>
  )
}
