import { useEffect, useState } from 'react'
import { api } from '../api'
import { Button, Card, ErrorText, Title } from '../ui'
import { useLoad } from '../useLoad'

type RecentProject = {
  name: string
  weapon: string
  modified: string
  exists: boolean
}

const CHANGELOG = [
  {
    version: '0.3.0',
    notes: [
      'Gun Animator completo: abrir .glb, animar peças (10 movimentos), brilho, efeitos com prévia',
      'Abas Anexos, Texture Lab, Meta & Inventory e Cloud Vault funcionando',
      'Exportação FiveM: resource pronto (fxmanifest, weapons.meta, client.lua)',
    ],
  },
  {
    version: '0.2.0',
    notes: ['Licenças por PC (HWID): resgatar key e ativar neste computador', 'Nova identidade visual (preto, bordô e bege)'],
  },
  {
    version: '0.1.0',
    notes: ['Login pelo navegador com aprovação do computador', 'Plano, add-ons e dispositivos', 'Abas do estúdio reservadas'],
  },
]

/** Dashboard do launcher: assinatura, add-ons, changelog, projetos recentes. */
export function Overview() {
  const { data: me, error } = useLoad(api.me)
  const [projects, setProjects] = useState<RecentProject[]>([])
  const [projectsLoaded, setProjectsLoaded] = useState(false)

  useEffect(() => {
    let alive = true
    api.listProjects()
      .then((p) => { if (alive) setProjects(p) })
      .catch(() => { if (alive) setProjects([]) })
      .finally(() => { if (alive) setProjectsLoaded(true) })
    return () => { alive = false }
  }, [])

  return (
    <div className="flex h-full w-full flex-col overflow-y-auto px-8 py-6">
      <div className="mx-auto w-full max-w-5xl flex flex-col gap-6 vl-animate-fade-in">
        <div className="flex items-baseline justify-between">
          <h1 className="text-2xl font-black tracking-[0.2em] text-sand">DASHBOARD</h1>
          <p className="font-mono text-[11px] text-ink/40">VELLUM Launcher · FiveM Weapon Studio</p>
        </div>

        <ErrorText>{error}</ErrorText>

        {me && (
          <div className="grid gap-4 md:grid-cols-3 vl-animate-slide-up">
            <Card className="relative overflow-hidden">
              <div className="absolute right-0 top-0 h-24 w-24 rounded-bl-[48px] bg-wine/10 blur-xl" />
              <p className="text-sm text-ink/55">Plano atual</p>
              <p className="mt-1 text-2xl font-bold tracking-[0.25em] text-champagne" data-testid="plan">
                {me.plan.toUpperCase()}
              </p>
              {me.plan === 'free' ? (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button onClick={() => { /* navegar para licenças */ }}>Ativar licença</Button>
                  <Button variant="ghost" onClick={() => void api.openSite('/precos')}>Ver planos</Button>
                </div>
              ) : null}
            </Card>

            <Card>
              <p className="text-sm text-ink/55">Add-ons desbloqueados</p>
              <p className="mt-1 font-mono text-sm text-champagne/80">{me.addons.length ? me.addons.join(', ') : 'Nenhum'}</p>
            </Card>

            <Card>
              <p className="text-sm text-ink/55">Este PC</p>
              <p className="mt-1 font-mono text-sm text-champagne/80">{me.device.name}</p>
            </Card>
          </div>
        )}

        <Card className="vl-animate-slide-up vl-stagger-1">
          <div className="flex items-center justify-between">
            <p className="text-sm text-ink/55">Projetos recentes</p>
            {projects.length > 0 ? (
              <span className="font-mono text-[11px] text-ink/40">{projects.length} projeto(s)</span>
            ) : null}
          </div>

          {!projectsLoaded ? (
            <p className="mt-2 text-sm text-ink/40">Carregando…</p>
          ) : projects.length === 0 ? (
            <p className="mt-2 text-sm text-ink/50">
              Nenhum projeto ainda. Abra o <span className="text-champagne">Gun Animator</span> para começar.
            </p>
          ) : (
            <div className="mt-3 grid gap-2 md:grid-cols-2">
              {projects.slice(0, 6).map((p) => (
                <div
                  key={p.name}
                  className="flex items-center justify-between rounded-lg border border-sand/10 bg-black/40 px-3 py-2 transition hover:border-sand/30 hover:bg-sand/5"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono text-sm text-champagne/90">{p.name}</p>
                    <p className="truncate font-mono text-[11px] text-ink/40">
                      {p.weapon} · {p.modified}
                    </p>
                  </div>
                  {p.exists ? (
                    <button
                      type="button"
                      onClick={() => { /* abrir no animator */ }}
                      className="shrink-0 rounded-md border border-sand/20 px-2.5 py-1 font-mono text-[10.5px] uppercase tracking-wider text-sand/90 transition hover:border-sand/60"
                    >
                      Abrir
                    </button>
                  ) : (
                    <span className="shrink-0 font-mono text-[10px] uppercase text-ink/30">arquivo sumiu</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="vl-animate-slide-up vl-stagger-2">
          <p className="text-sm text-ink/55">Novidades</p>
          {CHANGELOG.map((c) => (
            <div key={c.version} className="mt-3 border-l-2 border-wine/40 pl-3">
              <p className="font-mono text-sm font-bold text-champagne">v{c.version}</p>
              <ul className="mt-1 space-y-0.5 text-sm text-ink/70">
                {c.notes.map((n) => (
                  <li key={n} className="flex gap-2">
                    <span className="text-wine">›</span> {n}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </Card>
      </div>
    </div>
  )
}