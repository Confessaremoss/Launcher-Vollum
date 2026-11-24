import { useState, type FormEvent } from 'react'
import { api } from '../api'
import { errorMessage, isLauncherError } from '../messages'
import { Button, Card, ErrorText, Field } from '../ui'

export function Mfa({ onDone, onBack }: { onDone: () => void; onBack: () => void }) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const code = String(new FormData(e.currentTarget).get('code') ?? '')
    setBusy(true)
    setError(null)
    try {
      await api.verifyMfa(code)
      onDone()
    } catch (err) {
      if (isLauncherError(err) && err.code === 'sem_login_pendente') return onBack()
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
            <p className="text-sm text-silver/70">Digite o código de 6 dígitos do seu app autenticador.</p>
            <Field label="Código" name="code" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" required autoFocus />
            <ErrorText>{error}</ErrorText>
            <Button type="submit" disabled={busy}>Verificar</Button>
            <Button type="button" variant="ghost" onClick={onBack}>Voltar</Button>
          </form>
        </Card>
      </div>
    </div>
  )
}
