import { useState } from 'react'
import { api, type License } from '../api'
import { errorMessage } from '../messages'
import { Badge, Button, ErrorText, PageHeader, Panel } from '../ui'
import { useLoad } from '../useLoad'
import { TokenCoin } from '../app/plan'

const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '—')
const PLAN_LABEL: Record<string, string> = { free: 'Grátis', pro: 'Pro', studio: 'Studio', enterprise: 'Enterprise' }
const COLS = 'grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_96px_minmax(0,1fr)_auto] items-center gap-3 px-3'

function status(l: License): { text: string; tone: 'wine' | 'muted' | 'beige' } {
  if (l.status === 'pending') return { text: 'Pendente', tone: 'muted' }
  if (l.expired) return { text: 'Expirado', tone: 'muted' }
  if (l.where === 'this') return { text: 'Neste PC', tone: 'wine' }
  if (l.where === 'other') return { text: 'Outro PC', tone: 'muted' }
  return { text: 'Disponível', tone: 'beige' }
}

/** Licenças da conta: cada uma vale num PC só. Ativar aqui prende a licença a este PC (HWID). */
export function Licenses({ onSessionLost, onChanged }: { onSessionLost: () => void; onChanged: () => void }) {
  const { data, error, reload } = useLoad(api.licenses, onSessionLost)
  const { data: me } = useLoad(api.me, onSessionLost)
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

  // Resgata a key e já ativa neste PC (a key resgatada é a única livre com o mesmo final).
  const redeemAndActivate = async (raw: string) => {
    await api.redeemKey(raw)
    const hint = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-4)
    const target = (await api.licenses()).find((l) => l.status === 'available' && l.where === 'none' && !l.expired && l.keyHint === hint)
    if (target) await api.activateLicense(target.id)
  }

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title="Licenças" right={<TokenCoin />} />
      <div className="flex max-w-4xl flex-col gap-4 p-6">
        <Panel title="Plano atual" accent>
          <div className="flex flex-col gap-1.5 p-3">
            <div className="flex items-center gap-2">
              <p className="text-base font-semibold text-sand">{me ? PLAN_LABEL[me.plan] ?? me.plan : '…'}</p>
              {me ? <Badge tone={me.plan === 'free' ? 'muted' : 'wine'}>{me.plan === 'free' ? 'Plano grátis' : me.plan}</Badge> : null}
            </div>
            <p className="text-xs text-sand/55">
              {me?.addons.length ? `Add-ons: ${me.addons.join(', ')}` : 'Sem add-ons.'} Cada licença fica presa a um PC (HWID); só o administrador pode resetar.
            </p>
          </div>
        </Panel>

        <Panel title="Ativar licença">
          <form className="flex flex-col gap-2 p-3" onSubmit={(e) => { e.preventDefault(); void run(() => redeemAndActivate(key), 'Key ativada neste PC.').then(() => setKey('')) }}>
            <label className="grid grid-cols-[minmax(72px,40%)_minmax(0,1fr)] items-center gap-2 text-xs text-sand/55">
              Chave
              <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="VLM-XXXX-XXXX-XXXX-XXXX" spellCheck={false} required
                className="h-7 min-w-0 rounded-[2px] border border-sand/20 bg-ink-800 px-2 font-mono text-xs text-sand outline-none placeholder:text-sand/35 focus:border-sand" />
            </label>
            <p className="text-[11px] leading-snug text-sand/55">Ao ativar, a key fica presa a este PC (HWID) para sempre: não dá para desvincular. Key grátis: pegue com <span className="font-mono text-sand">/key</span> no Discord do VELLUM; é uma por PC e por conta. Upgrade: ative a key nova aqui.</p>
            <div className="flex gap-2">
              <Button type="submit" disabled={busy || !key.trim()}>Ativar</Button>
              <Button type="button" variant="ghost" onClick={() => void api.openSite('/precos')}>Comprar no site</Button>
            </div>
          </form>
        </Panel>
        {msg ? (msg.ok ? <p role="status" className="border-l-2 border-wine bg-wine/[0.18] px-3 py-1.5 text-xs text-sand">{msg.text}</p> : <ErrorText>{msg.text}</ErrorText>) : null}
        <ErrorText>{error}</ErrorText>

        <Panel title="Histórico" right={data ? `${data.length}` : undefined}>
          <div className={`${COLS} h-7 border-b border-sand/10 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55`}>
            <span>Plano</span><span>Key</span><span>Fim</span><span>Status</span><span />
          </div>
          {data?.length === 0 ? <p className="px-3 py-3 text-xs text-sand/55">Nenhuma licença na conta.</p> : null}
          {data?.map((l) => {
            const st = status(l)
            return (
              <div key={l.id} className={`${COLS} min-h-[36px] border-b border-sand/10 text-xs text-sand/75 last:border-0`}>
                <span className="truncate text-sand">{PLAN_LABEL[l.plan] ?? l.plan}{l.durationDays && !l.expiresAt ? <span className="ml-1 font-mono text-sand/55">· {l.durationDays} dias</span> : null}</span>
                <span className="truncate font-mono tabular-nums">{l.keyHint ? `VLM-····-${l.keyHint}` : '—'}</span>
                <span className="font-mono tabular-nums">{l.expiresAt ? date(l.expiresAt) : l.durationDays ? '—' : 'Vitalícia'}</span>
                <span><Badge tone={st.tone}>{st.text}</Badge></span>
                <span className="flex justify-end">
                  {l.status === 'available' && l.where === 'none' && !l.expired ? (
                    <Button disabled={busy} onClick={() => void run(() => api.activateLicense(l.id), 'Licença ativada neste PC.')}>Ativar neste PC</Button>
                  ) : null}
                </span>
              </div>
            )
          })}
        </Panel>
        <TokenHistory onSessionLost={onSessionLost} />
      </div>
    </div>
  )
}

const ACTION_LABEL: Record<string, string> = {
  texture: 'Textura / livery / UV', handling: 'handling.meta', cloth: 'Roupa', weapon: 'Arma', vehicle: 'Veículo', tattoo: 'Tatuagem', vehicle_pro: 'Veículo (PRO)',
}

/** Extrato de consumo de tokens (imutável no servidor). */
function TokenHistory({ onSessionLost }: { onSessionLost: () => void }) {
  const { data, error } = useLoad(api.tokenHistory, onSessionLost)
  const cols = 'grid grid-cols-[minmax(0,1.4fr)_96px_96px_minmax(0,1fr)] items-center gap-3 px-3'
  return (
    <Panel title="Consumo de tokens">
      {error ? <ErrorText>{error}</ErrorText> : null}
      <div className={`${cols} h-7 border-b border-sand/10 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55`}>
        <span>Ação</span><span className="text-right">Tokens</span><span className="text-right">Saldo</span><span className="text-right">Data/Hora</span>
      </div>
      {data?.length === 0 ? <p className="px-3 py-3 text-xs text-sand/55">Nenhuma exportação cobrada ainda.</p> : null}
      {data?.map((e, i) => (
        <div key={`${e.createdAt}-${i}`} className={`${cols} min-h-[32px] border-b border-sand/10 text-xs text-sand/75 last:border-0`}>
          <span className="truncate text-sand">{ACTION_LABEL[e.action] ?? e.action}</span>
          <span className="text-right font-mono tabular-nums text-sand">−{e.cost}</span>
          <span className="text-right font-mono tabular-nums">{e.balanceAfter}</span>
          <span className="text-right font-mono tabular-nums">{new Date(e.createdAt).toLocaleString('pt-BR')}</span>
        </div>
      ))}
    </Panel>
  )
}
