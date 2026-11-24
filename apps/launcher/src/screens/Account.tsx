import { useState, type FormEvent } from 'react'
import { api } from '../api'
import { errorMessage } from '../messages'
import { Button, Card, ErrorText, Field, Title } from '../ui'
import { useLoad } from '../useLoad'

export function Account({ onSessionLost }: { onSessionLost: () => void }) {
  const { data: me, error, reload } = useLoad(api.me, onSessionLost)
  const [enroll, setEnroll] = useState<{ qr: string; secret: string } | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function start(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setFormError(null)
    try {
      setEnroll(await api.mfaEnrollStart(String(new FormData(e.currentTarget).get('password') ?? '')))
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function confirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setFormError(null)
    try {
      await api.mfaEnrollConfirm(String(new FormData(e.currentTarget).get('code') ?? ''))
      setEnroll(null)
      await reload()
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Title>Conta e segurança</Title>
      <ErrorText>{error}</ErrorText>
      {me && (
        <Card className="flex flex-col gap-2">
          <p className="text-sm text-silver/60">E-mail</p>
          <p>{me.email}</p>
          <p className="mt-3 text-sm text-silver/60">Verificação em duas etapas</p>
          <p className={me.mfaEnabled ? 'text-champagne' : ''}>{me.mfaEnabled ? 'Ativa' : 'Desativada'}</p>
        </Card>
      )}
      {me && !me.mfaEnabled && (
        <Card className="flex flex-col gap-4">
          {!enroll ? (
            <form onSubmit={start} className="flex flex-col gap-4">
              <p className="text-sm text-silver/70">Proteja a conta com um app autenticador. Confirme sua senha para começar.</p>
              <Field label="Senha" name="password" type="password" autoComplete="current-password" required />
              <ErrorText>{formError}</ErrorText>
              <Button type="submit" disabled={busy}>Ativar verificação em duas etapas</Button>
            </form>
          ) : (
            <form onSubmit={confirm} className="flex flex-col gap-4">
              <p className="text-sm text-silver/70">Escaneie o QR code no app autenticador e digite o código gerado.</p>
              <img src={enroll.qr} alt="QR code para o app autenticador" width={192} height={192} className="rounded-lg bg-silver p-2" />
              <p className="text-xs text-silver/50">
                Sem câmera? Digite a chave: <code className="text-champagne">{enroll.secret}</code>
              </p>
              <Field label="Código" name="code" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" required />
              <ErrorText>{formError}</ErrorText>
              <Button type="submit" disabled={busy}>Confirmar</Button>
            </form>
          )}
        </Card>
      )}
    </div>
  )
}
