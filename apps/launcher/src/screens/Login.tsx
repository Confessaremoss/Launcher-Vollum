import { useState, type FormEvent } from 'react'
import { api } from '../api'
import { errorMessage } from '../messages'
import { Button, Card, ErrorText, Field, StudioBackdrop, VellumLogo, Wordmark } from '../ui'

const KEY_FORMAT = /^VLM-?[A-HJ-NP-Z2-9]{4}-?[A-HJ-NP-Z2-9]{4}-?[A-HJ-NP-Z2-9]{4}-?[A-HJ-NP-Z2-9]{4}$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** VLM-XXXX-XXXX-XXXX-XXXX enquanto a pessoa digita (aceita colar com ou sem traços). */
export function formatKey(raw: string): string {
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 19)
  const body = c.startsWith('VLM') ? c.slice(3) : c
  const groups = body.match(/.{1,4}/g) ?? []
  return c.length <= 3 && 'VLM'.startsWith(c) ? c : ['VLM', ...groups].join('-')
}

/**
 * Ativação: E-mail + Key (sem senha). A validação de verdade é no servidor: e-mail da conta dona,
 * key ativa, presa a este PC (HWID) na primeira entrada. `email` preenchido = sessão sem key neste PC.
 */
export function Login({ onDone, email: initialEmail = '' }: { onDone: () => void; email?: string }) {
  const [email, setEmail] = useState(initialEmail)
  const [key, setKey] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const valid = EMAIL.test(email.trim()) && KEY_FORMAT.test(key.trim())

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true)
    setMessage(null)
    try {
      await api.keyLogin(email.trim(), key.trim())
      onDone()
    } catch (err) {
      setMessage(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="relative grid h-full place-items-center overflow-hidden bg-black px-4">
      <StudioBackdrop />
      <div className="relative flex w-[min(440px,92%)] flex-col gap-6">
        <div className="flex flex-col items-center gap-5">
          <VellumLogo className="h-16 w-auto" />
          <Wordmark size="lg" sub="FiveM 3D & Asset Suite" />
        </div>
        <Card className="flex flex-col gap-5 border-sand/10 bg-ink-900 p-6">
          <div className="flex flex-col gap-1">
            <h1 className="text-sm font-semibold text-sand">Ativação</h1>
            <p className="text-xs text-sand/55">{initialEmail ? 'Esta sessão não tem key ativa neste PC. Ative uma key para continuar.' : 'Digite o e-mail e a key de ativação que você recebeu.'}</p>
          </div>
          <form className="flex flex-col gap-4" onSubmit={(e) => void submit(e)} noValidate>
            <Field label="E-mail" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="voce@email.com" maxLength={254} required />
            <Field label="Key de ativação" value={key} onChange={(e) => setKey(formatKey(e.target.value))} placeholder="VLM-XXXX-XXXX-XXXX-XXXX" autoComplete="off" spellCheck={false} required />
            <p className="text-[11px] leading-snug text-sand/55">Na primeira entrada a key fica presa a este PC para sempre: ela não abre o VELLUM em outro computador. Key grátis: use /key no Discord do VELLUM.</p>
            <ErrorText>{message}</ErrorText>
            <Button size="lg" className="w-full" type="submit" disabled={!valid || busy}>{busy ? 'Validando…' : 'Ativar e entrar'}</Button>
          </form>
        </Card>
      </div>
    </div>
  )
}
