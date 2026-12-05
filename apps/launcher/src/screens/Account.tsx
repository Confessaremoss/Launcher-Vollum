import type { ReactNode } from 'react'
import { api } from '../api'
import { Badge, Button, ErrorText, PageHeader, Panel } from '../ui'
import { useLoad } from '../useLoad'

const PLAN_LABEL: Record<string, string> = { free: 'Plano grátis', pro: 'Pro', studio: 'Studio', enterprise: 'Enterprise' }

function Row({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="grid min-h-[30px] grid-cols-[minmax(96px,30%)_minmax(0,1fr)] items-center gap-3">
      <span className="truncate text-xs text-sand/55">{label}</span>
      <span className={`flex h-7 min-w-0 items-center truncate vl-cut-sm border border-sand/10 bg-ink-800 px-2 text-xs text-sand ${mono ? 'font-mono tabular-nums' : ''}`}>{children}</span>
    </div>
  )
}

/** Conta no Launcher: tudo dentro do app (dados lidos da API, que é quem decide). Licenças e PCs têm telas próprias. */
export function Account({ onSessionLost, onLogout }: { onSessionLost: () => void; onLogout?: () => void }) {
  const { data: me, error } = useLoad(api.me, onSessionLost)
  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title="Conta" />
      <div className="flex max-w-3xl flex-col gap-4 p-6">
        <ErrorText>{error}</ErrorText>
        {me ? (
          <>
            <Panel title="Perfil">
              <div className="flex flex-col gap-2 p-3">
                <Row label="E-mail" mono><span className="truncate" title={me.email}>{me.email}</span></Row>
                <Row label="Plano"><Badge tone={me.plan === 'free' ? 'muted' : 'wine'}>{PLAN_LABEL[me.plan] ?? me.plan}</Badge></Row>
              </div>
            </Panel>
            <Panel title="Sessão">
              <div className="flex flex-col gap-2 p-3 text-xs text-sand/75">
                <p>Conectado neste PC (<span className="font-mono text-sand" title={me.device.name}>{me.device.name}</span>) com e-mail + key.</p>
                {onLogout ? <div><Button variant="ghost" onClick={onLogout}>Sair deste PC</Button></div> : null}
              </div>
            </Panel>
          </>
        ) : null}
      </div>
    </div>
  )
}
