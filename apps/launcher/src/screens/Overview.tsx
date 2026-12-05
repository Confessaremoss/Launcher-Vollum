// Hub inicial: acesso rápido às ferramentas, projetos recentes e o estado do ambiente.
import { useEffect, useState } from 'react'
import { vault } from '../modules/vault/vaultStore'
import { api } from '../api'
import { Badge, Button, ErrorText, PageHeader } from '../ui'
import { btn } from '../app/buttons'
import { Icon, routeIcon } from '../app/icons'
import { useLoad } from '../useLoad'
import { projectStore } from '../animator/store'
import type { Project } from '../animator/types'
import type { AppRoute } from '../app/moduleRegistry'
import { listRecent, removeRecent, type RecentProject } from '../app/recent'
import { WORKSPACE_DIR, getGtaPath, looksLikeGtaPath, setGtaPath } from '../app/environment'

type QuickTool = { route: AppRoute; group: string; name: string; text: string; keys?: string; soon?: boolean }

const TOOLS: QuickTool[] = [
  { route: 'animator', group: 'Armas', name: 'Gun Animator', text: 'Abrir .ydr/.glb, animar peças, efeitos e exportar o add-on.', keys: 'Ctrl 1' },
  { route: 'weapons', group: 'Armas', name: 'Arma e Export', text: 'Arma, anexos e efeitos; exporta o add-on com as animações.', keys: 'Ctrl 2' },
  { route: 'texture', group: 'Armas', name: 'Texturas', text: 'Trocar e ajustar texturas e materiais da arma.', keys: 'Ctrl 3' },
  { route: 'meta', group: 'Armas', name: 'Meta & Inventory', text: 'Arquivos .meta e item de inventário gerados.', keys: 'Ctrl 4' },
  { route: 'asset-explorer', group: 'Roupas', name: 'VELLUM Explorer', text: 'Navegar no GTA V, .rpf e dumps; catálogo das roupas base.', keys: 'Ctrl 5' },
  { route: 'clothing', group: 'Roupas', name: 'Cloth Studio', text: 'Montar coleções de roupa para FiveM.', keys: 'Ctrl 6' },
  { route: 'vehicle', group: 'Carros', name: 'Vehicle Editor', text: 'Abrir .yft/.ytd/.meta ou o .zip do addon e ver a estrutura real.', keys: 'Ctrl 8' },
  { route: 'livery', group: 'Carros', name: 'Texture Studio', text: 'Texturas do .ytd, UV map real por slot e livery no 3D.', keys: 'Ctrl 9' },
  { route: 'handling', group: 'Carros', name: 'Handling', text: 'handling.meta com presets e pista de testes com o próprio carro.', keys: 'Ctrl 0' },
  { route: 'tattoo', group: 'Tatuagens', name: 'Criador de Tatuagens', text: 'Tatuagens no corpo 3D e pack FiveM com coleção, loja e comando de teste.' },
  { route: 'vault', group: 'Cloud Vault', name: 'Cloud Vault', text: 'Guardar e restaurar projetos, texturas e packs.', keys: 'Ctrl 7' },
]

/** Changelog local (sem rede): o que mudou nas últimas versões. */
const NEWS: Array<{ version: string; notes: string[] }> = [
  { version: '0.46.0', notes: ['Interface em inglês por padrão, com português e espanhol.', 'Handling Lab: curva contínua de força × arrasto, Setup A vs. B, frenagem, G lateral e alertas de física.', 'Presets de arma por classe, pontos de encaixe no 3D e ajuste fino + espelhar nas tatuagens.'] },
  { version: '0.45.0', notes: ['Texture Studio lista as texturas pedidas pelo modelo mesmo sem imagem e mostra o UV do carro inteiro.'] },
  { version: '0.44.0', notes: ['Texturas do carro de todos os .ytd e das embutidas, com alfa real e diagnóstico.', 'UV map com canal automático e resolução de exportação.'] },
]

function when(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}

export function Overview({ onSessionLost, onLicenses, onOpen }: { onSessionLost: () => void; onLicenses: () => void; onOpen: (route: AppRoute) => void }) {
  const { data: me, error } = useLoad(api.me, onSessionLost)
  const [recent, setRecent] = useState<RecentProject[]>(listRecent)
  const [gta, setGta] = useState(getGtaPath)
  const [editingGta, setEditingGta] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [catalog, setCatalog] = useState<number | null>(null)
  const [vaultCount, setVaultCount] = useState<number | null>(null)
  useEffect(() => {
    void api.explorer.queryCatalog('', null, '', 0, 1).then((r) => setCatalog(r.total)).catch(() => setCatalog(0))
    void vault.list().then((l) => setVaultCount(l.length)).catch(() => setVaultCount(0))
  }, [])

  const openRecent = (r: RecentProject) => {
    if (!r.body) {
      setNotice(`"${r.name}" é grande demais para guardar aqui. Abra o arquivo pelo botão "Abrir projeto".`)
      onOpen(r.route)
      return
    }
    try {
      const p = JSON.parse(r.body) as Project
      if (r.tool === 'animator') projectStore.set(p)
      onOpen(r.route)
    } catch {
      setNotice(`Não foi possível ler "${r.name}". Ele foi tirado da lista.`)
      removeRecent(r.id)
      setRecent(listRecent())
    }
  }

  const saveGta = (value: string) => {
    setGtaPath(value)
    setGta(getGtaPath())
    setEditingGta(false)
  }

  const pickGta = () => void api.explorer.pickFolder('Pasta do GTA V').then((p) => { if (p) saveGta(p) }).catch(() => setEditingGta(true))
  const row = 'flex min-h-[44px] min-w-0 items-center gap-3 border-b border-sand/10 py-1.5 last:border-0'

  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title="Início" meta={me ? me.email : 'Carregando…'} />
      <div className="flex flex-col gap-3 px-6 pt-4">
        <ErrorText>{error}</ErrorText>
        {notice ? <p role="status" className="border-l-2 border-wine bg-wine/[0.18] px-3 py-1.5 text-xs text-sand">{notice}</p> : null}
      </div>

      <div className="grid flex-1 items-start gap-6 px-6 py-4 lg:grid-cols-[minmax(0,1fr)_clamp(320px,28vw,460px)]">
        <div className="flex min-w-0 flex-col gap-6">
          <section aria-label="Acesso rápido" className="flex flex-col">
            <SectionTitle>Acesso rápido</SectionTitle>
            <div className="grid gap-2 sm:grid-cols-2">
              {TOOLS.map((t) => (
                <button key={t.route} type="button" disabled={t.soon} onClick={() => onOpen(t.route)}
                  className="group flex min-h-[104px] flex-col gap-1.5 rounded-none border border-sand/10 bg-ink-900 p-3.5 text-left transition-colors duration-150 hover:border-sand/30 hover:shadow-[inset_0_-1px_0_#FFFFFF] disabled:cursor-default disabled:opacity-40">
                  <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/35">
                    <Icon name={routeIcon(t.route)} className="h-3.5 w-3.5 text-sand/55" />
                    <span className="min-w-0 flex-1 truncate">{t.group}</span>
                    {t.keys ? <kbd className="inline-flex h-4 shrink-0 items-center whitespace-nowrap vl-cut-sm border border-sand/20 px-1.5 font-mono text-[10px] normal-case tracking-wide text-sand/75">{t.keys}</kbd> : null}
                  </span>
                  <span className="mt-1 text-sm font-semibold text-sand">{t.name}</span>
                  <span className="text-xs leading-relaxed text-sand/55">{t.text}</span>
                </button>
              ))}
            </div>
          </section>

          <section aria-label="Novidades" className="flex flex-col">
            <SectionTitle>Novidades</SectionTitle>
            <div className="flex flex-col">
              {NEWS.length === 0 ? <p className="py-2.5 text-xs text-sand/55">Nenhuma novidade ainda.</p> : null}
              {NEWS.map((n) => (
                <div key={n.version} className="grid grid-cols-[72px_minmax(0,1fr)] gap-4 border-b border-sand/10 py-2.5 last:border-0">
                  <span className="font-mono text-xs tabular-nums text-sand">v{n.version}</span>
                  <ul className="flex flex-col gap-1 text-xs text-sand/75">
                    {n.notes.map((x) => <li key={x} className="flex gap-2"><span aria-hidden="true" className="text-sand/35">—</span><span>{x}</span></li>)}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </div>

        <aside className="flex min-w-0 flex-col gap-6">
          <div className="flex h-9 items-center justify-end gap-2">
            {me ? <Badge tone={me.plan === 'free' ? 'muted' : 'wine'}>{me.plan === 'free' ? 'Plano grátis' : me.plan}</Badge> : null}
            {me?.plan === 'free' ? <Button onClick={onLicenses}><Icon name="licenses" className="h-3.5 w-3.5" />Ativar licença</Button> : null}
          </div>

          <section aria-label="Projetos recentes" className="flex flex-col">
            <SectionTitle>Projetos recentes</SectionTitle>
            <div className="flex flex-col">
              {recent.length === 0 ? (
                <p className="py-4 text-xs text-sand/35">Nenhum projeto ainda. Salve um projeto no Gun Animator ou no Cloth Studio e ele aparece aqui.</p>
              ) : recent.map((r) => (
                <div key={r.id} className="group flex min-h-[44px] items-center gap-3 border-b border-sand/10 py-1.5 last:border-0">
                  <span className="grid h-7 w-7 shrink-0 place-items-center vl-cut-sm border border-sand/10 bg-ink-900 text-sand/55">
                    <Icon name={r.tool === 'animator' ? 'animator' : 'clothing'} className="h-3.5 w-3.5" />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate font-mono text-xs text-sand" title={r.name}>{r.name}</span>
                    <span className="truncate text-[11px] text-sand/55">{r.tool === 'animator' ? 'Gun Animator' : 'Cloth Studio'} · <span className="font-mono tabular-nums">{when(r.savedAt)}</span></span>
                  </div>
                  <button type="button" aria-label={`Tirar ${r.name} da lista`} onClick={() => { removeRecent(r.id); setRecent(listRecent()) }}
                    className="h-7 shrink-0 px-1 text-[11px] text-sand/35 opacity-0 hover:text-sand group-hover:opacity-100 focus:opacity-100">tirar</button>
                  <button type="button" onClick={() => openRecent(r)} className={btn()}>Abrir</button>
                </div>
              ))}
            </div>
          </section>

          <section aria-label="Ambiente" className="flex flex-col">
            <SectionTitle>Ambiente</SectionTitle>
            <dl className="flex flex-col text-xs">
              <div className={row}>
                <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 ${gta ? 'bg-sand' : 'bg-wine'}`} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <dt className="text-sand/75">Pasta do GTA V</dt>
                  {editingGta ? (
                    <form onSubmit={(e) => { e.preventDefault(); saveGta(new FormData(e.currentTarget).get('gta')?.toString() ?? '') }} className="flex items-center gap-1">
                      <input name="gta" defaultValue={gta} autoFocus placeholder="Cole o caminho da pasta do GTA V" aria-label="Pasta do GTA V"
                        className="h-6 min-w-0 flex-1 vl-cut-sm border border-sand/20 bg-ink-800 px-1.5 font-mono text-[11px] text-sand outline-none focus:border-sand" />
                      <button type="button" onClick={() => setEditingGta(false)} className="text-[11px] text-sand/35 hover:text-sand">cancelar</button>
                    </form>
                  ) : (
                    <dd className="truncate font-mono text-[11px] text-sand/55" title={gta || undefined}>{gta || 'não configurada'}{gta && !looksLikeGtaPath(gta) ? ' · caminho estranho' : ''}</dd>
                  )}
                </div>
                <button type="button" onClick={pickGta} className={btn()}>Trocar</button>
              </div>
              <div className={row}>
                <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 ${catalog ? 'bg-sand' : 'bg-sand/35'}`} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <dt className="text-sand/75">Catálogo de roupas</dt>
                  <dd className="truncate font-mono text-[11px] tabular-nums text-sand/55">{catalog === null ? '…' : catalog ? `Montado · ${catalog.toLocaleString('pt-BR')} peças` : 'não montado'}</dd>
                </div>
                {catalog ? <Badge tone="muted">Pronto</Badge> : <button type="button" onClick={() => onOpen('asset-explorer')} className={btn()}>Montar</button>}
              </div>
              <div className={row}>
                <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 bg-sand" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <dt className="text-sand/75">Workspace</dt>
                  <dd className="truncate font-mono text-[11px] text-sand/55" title={WORKSPACE_DIR}>{WORKSPACE_DIR}</dd>
                </div>
                <button type="button" onClick={() => void api.openWorkspace()} title="Abrir a pasta" aria-label="Abrir a pasta do workspace" className={btn('secondary', 'icon')}><Icon name="folder" className="h-3.5 w-3.5" /></button>
              </div>
              <div className={row}>
                <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 bg-sand" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <dt className="text-sand/75">Cloud Vault</dt>
                  <dd className="truncate font-mono text-[11px] tabular-nums text-sand/55">{vaultCount === null ? '…' : `local neste PC · ${vaultCount} ${vaultCount === 1 ? 'item' : 'itens'}`}</dd>
                </div>
                <button type="button" onClick={() => onOpen('vault')} className="shrink-0"><Badge tone="muted">Local</Badge></button>
              </div>
            </dl>
          </section>
        </aside>
      </div>
    </div>
  )
}

function SectionTitle({ children }: { children: string }) {
  return <h2 className="mb-2 flex h-7 items-center border-b border-sand/10 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">{children}</h2>
}
