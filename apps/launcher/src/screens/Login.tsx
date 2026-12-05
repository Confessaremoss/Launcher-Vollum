import { useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react'
import { api } from '../api'
import { errorMessage } from '../messages'
import { StudioBackdrop, VellumLogo, Wordmark } from '../ui'
import { tr } from '../i18n'
import { LanguageSelect } from '../i18n/LanguageSelect'

const KEY_FORMAT = /^VLM-?[A-HJ-NP-Z2-9]{4}-?[A-HJ-NP-Z2-9]{4}-?[A-HJ-NP-Z2-9]{4}-?[A-HJ-NP-Z2-9]{4}$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const LAST_EMAIL = 'vellum.lastEmail'

type Mode = 'register' | 'login'

/** VLM-XXXX-XXXX-XXXX-XXXX enquanto a pessoa digita (aceita colar com ou sem traços). */
export function formatKey(raw: string): string {
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 19)
  const body = c.startsWith('VLM') ? c.slice(3) : c
  const groups = body.match(/.{1,4}/g) ?? []
  return c.length <= 3 && 'VLM'.startsWith(c) ? c : ['VLM', ...groups].join('-')
}

function lastEmail(): string {
  try { return localStorage.getItem(LAST_EMAIL) ?? '' } catch { return '' }
}
function saveEmail(email: string | null) {
  try { if (email) localStorage.setItem(LAST_EMAIL, email); else localStorage.removeItem(LAST_EMAIL) } catch { /* sem storage: ignora */ }
}

const COPY: Record<Mode, { title: string; hint: string; action: string; busy: string }> = {
  register: {
    title: tr('Primeiro acesso'),
    hint: tr('Pegue sua key grátis com /key no Discord do VELLUM e vincule ao seu e-mail.'),
    action: 'Registrar e entrar',
    busy: 'Vinculando…',
  },
  login: {
    title: tr('Entrar'),
    hint: tr('Use o e-mail e a key que você já vinculou.'),
    action: 'Entrar',
    busy: 'Validando…',
  },
}

/**
 * Acesso: Registrar (1º acesso, vincula e-mail + key do Discord) e Entrar na mesma tela.
 * Tudo é decidido no servidor (modo conferido no banco, key presa a este PC). O front só envia.
 * `email` preenchido = sessão sem key ativa neste PC.
 */
export function Login({ onDone, email: initialEmail = '' }: { onDone: () => void; email?: string }) {
  const remembered = lastEmail()
  const [mode, setMode] = useState<Mode>(initialEmail ? 'register' : remembered ? 'login' : 'register')
  const [email, setEmail] = useState(initialEmail || remembered)
  const [key, setKey] = useState('')
  const [remember, setRemember] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [shake, setShake] = useState(0)
  const [ok, setOk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [showKey, setShowKey] = useState(false)
  const [lost, setLost] = useState(false)
  const emailOk = EMAIL.test(email.trim())
  const keyOk = KEY_FORMAT.test(key.trim())
  const valid = emailOk && keyOk
  const copy = COPY[mode]

  function switchMode(next: Mode) {
    if (next === mode || busy) return
    setMode(next)
    setError(null)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    setError(null)
    try {
      await api.keyLogin(email.trim(), key.trim(), mode, remember)
      saveEmail(remember ? email.trim().toLowerCase() : null)
      setOk(true)
      setTimeout(onDone, 450)
    } catch (err) {
      setError(errorMessage(err))
      setShake((n) => n + 1)
      setBusy(false)
    }
  }

  return (
    <div className="relative grid h-full place-items-center overflow-hidden bg-ink px-4">
      <StudioBackdrop />
      <LanguageSelect className="absolute right-4 top-4 z-10" />
      <div className="vl-rise relative flex w-[min(420px,92%)] flex-col gap-6">
        <div className="flex flex-col items-center gap-5">
          <VellumLogo className="h-14 w-auto" />
          <Wordmark size="lg" sub={tr('FiveM 3D & Asset Suite')} />
        </div>

        <div key={shake} className={`vl-cut-lg flex flex-col gap-5 border border-line bg-ink-800 p-6 ${shake ? 'vl-shake' : ''}`}>
          <div role="tablist" aria-label={tr('Acesso')} className="vl-cut-sm relative grid h-8 grid-cols-2 border border-line bg-ink-900 p-0.5">
            <span aria-hidden="true" className={`vl-cut-sm absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] bg-sand transition-transform duration-200 ease-[cubic-bezier(0.2,0.7,0.2,1)] ${mode === 'login' ? 'translate-x-full' : ''}`} />
            {(['register', 'login'] as const).map((m) => (
              <button key={m} type="button" role="tab" aria-selected={mode === m} disabled={busy} onClick={() => switchMode(m)}
                className={`relative z-10 text-xs font-medium transition-colors duration-200 ${mode === m ? 'text-ink' : 'text-mute hover:text-sand'}`}>
                {m === 'register' ? tr('Registrar') : tr('Entrar')}
              </button>
            ))}
          </div>

          <div key={mode} className="vl-tab-in flex flex-col gap-1" style={{ ['--vl-dx' as string]: mode === 'login' ? '8px' : '-8px' }}>
            <h1 className="text-sm font-semibold text-sand">{initialEmail ? tr('Ativar key neste PC') : copy.title}</h1>
            <p className="text-xs text-mute">{initialEmail ? tr('Esta sessão não tem key ativa neste PC. Ative uma key para continuar.') : copy.hint}</p>
          </div>

          <form className="flex flex-col gap-4" onSubmit={(e) => void submit(e)} noValidate>
            <Input label={tr('E-mail')} type="email" autoComplete="email" value={email} onChange={setEmail} placeholder={tr('voce@email.com')} maxLength={254}
              invalid={email.length > 0 && !emailOk} disabled={busy} />
            <Input label={tr('Key')} type={showKey ? 'text' : 'password'} value={key} onChange={(v) => setKey(formatKey(v))} placeholder={tr('VLM-XXXX-XXXX-XXXX-XXXX')} autoComplete="off" spellCheck={false} mono
              invalid={key.length > 0 && !keyOk} disabled={busy}
              action={<button type="button" onClick={() => setShowKey((v) => !v)} aria-pressed={showKey} className="vl-cut-sm h-9 shrink-0 border border-line bg-ink-900 px-2.5 text-[11px] text-mute transition-colors hover:border-mute hover:text-sand">{showKey ? tr('Ocultar') : tr('Mostrar')}</button>} />

            <div className="flex items-center justify-between gap-3">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-mute hover:text-sand">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} disabled={busy} className="size-3.5 accent-sand" />
                {tr('Lembrar sessão neste PC')}</label>
              <button type="button" onClick={() => setLost((v) => !v)} aria-expanded={lost} className="text-[11px] text-mute underline-offset-2 hover:text-sand hover:underline">{tr('Perdi minha key')}</button>
            </div>
            {lost ? (
              <div className="vl-pop vl-cut-sm border border-line bg-ink-900 px-2.5 py-2 text-[11px] leading-snug text-mute">
                <p>{tr('Por segurança a key não fica guardada em texto em lugar nenhum: nem o VELLUM consegue mostrá-la de novo.')}</p>
                <p className="mt-1">{tr('Key grátis: o')}{' '}<span className="font-mono text-sand">/key</span> {' '}{tr('no Discord mostra quando você pegou (1 por conta). Key comprada ou perdida, fale com o suporte no Discord para o admin resetar.')}</p>
              </div>
            ) : null}

            {mode === 'register' ? (
              <p className="text-[11px] leading-snug text-mute">{tr('Na primeira entrada a key fica presa a este PC e a este e-mail. Uma key grátis por conta do Discord.')}</p>
            ) : null}

            {error ? <p role="alert" className="vl-pop vl-cut-sm border border-mute bg-ink-800 px-2.5 py-1.5 text-xs text-sand">{error}</p> : null}
            {ok ? <p role="status" className="vl-pop vl-cut-sm border border-sand/60 bg-ink-800 px-2.5 py-1.5 text-xs text-sand">✓ {mode === 'register' ? tr('Key vinculada. Entrando…') : tr('Tudo certo. Entrando…')}</p> : null}

            <button type="submit" disabled={!valid || busy}
              className="vl-cut-sm relative h-9 w-full overflow-hidden border border-sand bg-sand text-xs font-medium text-ink transition-[background-color,opacity,transform] duration-150 hover:bg-sand/85 disabled:opacity-40">
              {busy && !ok ? <span aria-hidden="true" className="vl-progress absolute inset-y-0 left-0 w-1/3 bg-ink/10" /> : null}
              <span className="relative">{busy ? (ok ? 'Entrando…' : copy.busy) : copy.action}</span>
            </button>
          </form>
        </div>

        <p className="text-center text-[11px] text-mute">{tr('Sem key? Use')}{' '}<span className="font-mono text-sand">/key</span> {' '}{tr('no Discord do VELLUM.')}</p>
      </div>
    </div>
  )
}

function Input({ label, value, onChange, invalid, mono, action, ...props }: {
  label: string; value: string; onChange: (v: string) => void; invalid?: boolean; mono?: boolean; action?: ReactNode
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'>) {
  return (
    <label className="flex flex-col gap-1.5 text-[10px] font-medium uppercase tracking-[0.12em] text-mute">
      {label}
      <span className="flex gap-1.5 normal-case tracking-normal">
      <input {...props} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={invalid || undefined}
        className={`vl-cut-sm h-9 min-w-0 flex-1 border bg-ink-900 px-2.5 text-sm normal-case tracking-normal text-sand outline-none transition-colors duration-150 placeholder:text-sand/30 focus:border-sand disabled:opacity-60 ${mono ? 'font-mono tabular-nums' : ''} ${invalid ? 'border-mute' : 'border-line hover:border-mute/60'}`} />
      {action}
      </span>
    </label>
  )
}
