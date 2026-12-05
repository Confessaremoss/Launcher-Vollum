import type { ReactNode } from 'react'
import { api } from '../api'
import { Badge, Button, ErrorText, PageHeader, Panel } from '../ui'
import { useLoad } from '../useLoad'
import { tr } from '../i18n'
import { LanguageSelect } from '../i18n/LanguageSelect'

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
      <PageHeader title={tr('Conta')} />
      <div className="flex max-w-3xl flex-col gap-4 p-6">
        <ErrorText>{error}</ErrorText>
        {me ? (
          <>
            <Panel title={tr('Perfil')}>
              <div className="flex flex-col gap-2 p-3">
                <Row label={tr('E-mail')} mono><span className="truncate" title={me.email}>{me.email}</span></Row>
                <Row label={tr('Plano')}><Badge tone={me.plan === 'free' ? 'muted' : 'wine'}>{tr(PLAN_LABEL[me.plan] ?? me.plan)}</Badge></Row>
              </div>
            </Panel>
            <Panel title={tr('Preferências')}>
              <div className="flex flex-col gap-2 p-3">
                <label className="grid min-h-[30px] grid-cols-[minmax(96px,30%)_minmax(0,1fr)] items-center gap-3">
                  <span className="truncate text-xs text-sand/55">{tr('Idioma')}</span>
                  <LanguageSelect full className="w-full" />
                </label>
                <p className="text-[11px] text-sand/45">{tr('Fica salvo neste PC. Trocar recarrega a janela; a sessão continua.')}</p>
              </div>
            </Panel>
            <Panel title={tr('Sessão')}>
              <div className="flex flex-col gap-2 p-3 text-xs text-sand/75">
                <p>{tr('Conectado neste PC (')}<span className="font-mono text-sand" title={me.device.name}>{me.device.name}</span>{tr(') com e-mail + key.')}</p>
                {onLogout ? <div><Button variant="ghost" onClick={onLogout}>{tr('Sair deste PC')}</Button></div> : null}
              </div>
            </Panel>
          </>
        ) : null}
      </div>
    </div>
  )
}
