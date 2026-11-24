import { useState, type FormEvent } from 'react'
import { api } from '../api'
import { errorMessage } from '../messages'
import { Button, Card, ErrorText, Field } from '../ui'

export function Login({ onDone }: { onDone: (r: 'ok' | 'mfa_required') => void }) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    setBusy(true)
    setError(null)
    try {
      onDone(await api.login(String(f.get('email') ?? ''), String(f.get('password') ?? '')))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid h-full place-items-center">
      <div className="flex w-96 flex-col gap-6">
        <p className="text-center text-sm tracking-[0.6em] text-champagne">VELLUM</p>
        <Card>
          <form onSubmit={submit} className="flex flex-col gap-4">
            <Field label="E-mail" name="email" type="email" autoComplete="email" required autoFocus />
            <Field label="Senha" name="password" type="password" autoComplete="current-password" required />
            <ErrorText>{error}</ErrorText>
            <Button type="submit" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</Button>
          </form>
        </Card>
        <p className="text-center text-xs text-silver/50">Ainda não tem conta? Crie no site do VELLUM.</p>
      </div>
    </div>
  )
}
