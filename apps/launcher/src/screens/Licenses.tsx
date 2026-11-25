import { useState } from 'react'
import { api, type License } from '../api'
import { errorMessage } from '../messages'
import { Badge, Button, Card, ErrorText, Field, Title } from '../ui'
import { useLoad } from '../useLoad'

const date = (iso: string) => new Date(iso).toLocaleDateString('pt-BR')

function describe(l: License): string {
  if (l.status === 'pending') return 'Aguardando aprovação'
  if (l.expiresAt) return `${l.expired ? 'Venceu em' : 'Vale até'} ${date(l.expiresAt)}`
  if (l.durationDays) return `${l.durationDays} dias a partir da ativação`
  return 'Vitalícia'
}

/** Licenças da conta: cada uma vale num PC só. Ativar aqui prende a licença a este PC (HWID). */
export function Licenses({ onSessionLost, onChanged }: { onSessionLost: () => void; onChanged: () => void }) {
  const { data, error, reload } = useLoad(api.licenses, onSessionLost)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const run = async (fn: () => Promise<void>, ok: string) => {
    setBusy(true)
    setMsg(null)
    try {
      await fn()
      setMsg({ ok: true, text: ok })
      await reload()
      onChanged()
    } catch (e) {
      setMsg({ ok: false, text: errorMessage(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Title>Licenças</Title>
      <p className="text-sm text-silver/60">
        Cada licença vale em <span className="text-champagne">um PC</span>. Ao ativar aqui, ela fica presa a este computador. Para trocar de PC, peça o reset de HWID ao suporte.
      </p>

      <Card className="flex flex-col gap-4">
        <p className="font-semibold text-champagne">Resgatar key</p>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void run(() => api.redeemKey(key), 'Key resgatada. Agora ative abaixo.').then(() => setKey(''))
          }}
        >
          <div className="min-w-64 flex-1">
            <Field label="Key" value={key} onChange={(e) => setKey(e.target.value)} placeholder="VLM-XXXX-XXXX-XXXX-XXXX" spellCheck={false} required />
          </div>
          <Button type="submit" disabled={busy}>Resgatar</Button>
        </form>
      </Card>

      {msg && (msg.ok ? <p className="text-sm text-champagne">{msg.text}</p> : <ErrorText>{msg.text}</ErrorText>)}
      <ErrorText>{error}</ErrorText>

      {data && data.length === 0 && (
        <Card className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-silver/60">Nenhuma licença na conta.</p>
          <Button variant="ghost" onClick={() => void api.openSite('/painel/licencas')}>Pedir no site</Button>
        </Card>
      )}

      {data?.map((l) => (
        <Card key={l.id} className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-3">
              <p className="font-semibold tracking-[0.25em] text-champagne">{l.plan.toUpperCase()}</p>
              {l.where === 'this' && <Badge>Neste PC</Badge>}
              {l.where === 'other' && <Badge tone="muted">Outro PC</Badge>}
              {l.expired && <Badge tone="muted">Vencida</Badge>}
            </div>
            <p className="text-xs text-silver/50">{l.keyHint ? `VLM-····-${l.keyHint} · ` : ''}{describe(l)}</p>
          </div>
          {l.status === 'available' && l.where === 'none' && !l.expired && (
            <Button disabled={busy} onClick={() => void run(() => api.activateLicense(l.id), 'Licença ativada neste PC.')}>Ativar neste PC</Button>
          )}
        </Card>
      ))}
    </div>
  )
}
