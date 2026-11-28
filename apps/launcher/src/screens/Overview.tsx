// Hub inicial: acesso rápido às ferramentas, projetos recentes e o estado do ambiente.
import { useEffect, useState } from 'react'
import { vault } from '../modules/vault/vaultStore'
import { api } from '../api'
import { Badge, Button, ErrorText, Wordmark } from '../ui'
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
  { route: 'vault', group: 'Vault', name: 'Cloud Vault', text: 'Guardar e restaurar projetos, texturas e packs.', keys: 'Ctrl 7' },
]

const NEWS = [
  { version: '0.19.0', notes: ['Roupas do GTA com textura BC7 e cores certas (antes podiam ficar pretas)', 'Texturas mostra os mesmos objetos 3D girando do Gun Animator', 'Barra do personagem sem rolagem: luz, cores e braços no botão Estúdio', 'Instalador com metadados completos e SHA256SUMS na release'] },
  { version: '0.18.0', notes: ['Barra de status com a pasta do GTA V', 'Abaixo de 1440px: botões do topo viram ícone e os extras do viewport vão para Mais', 'Gun Animator: Sólido, Material e Wire; Texturas: Salvar com Ctrl+S'] },
  { version: '0.17.0', notes: ['Design system aplicado: superfícies, viewport mais claro, cantos secos, sem sombras', 'Início com painel Ambiente (GTA V, catálogo, workspace, Vault) com dados reais', 'Fluxo em 3 passos no Explorer e no Cloth Studio; barra recolhe em janela pequena (Ctrl+B)'] },
  { version: '0.16.0', notes: ['Personagem do GTA completo, da cabeça aos pés, com cor única', 'Braços automáticos pela manga (Só Mãos, Manga Curta, Completo) ou escolha manual', 'Estúdio mais limpo: só o seletor de cor, sem Pele do GTA e Respiração'] },
  { version: '0.15.0', notes: ['Roupa no personagem na mesma origem e escala do corpo, sem encaixe manual', 'Manequim claro com cor que troca de verdade; texturas no Explorer com erro visível', 'Meus arquivos com nome, descrição, prévia 3D e Visualizar; aba Carros em preparação'] },
  { version: '0.14.0', notes: ['Leitor do GTA novo (CodeWalker.Core): catálogo, corpo real, texturas e .ymt do pack', 'Galeria com miniaturas, Ctrl+clique para combinar peças no personagem', 'Cloth Studio com variações A/B/C, Editar PSD, Editar UV e exportações'] },
  { version: '0.13.0', notes: ['Explorer sem estouro de memória: .rpf mapeado, só os archives de roupa, peça extraída ao clicar', 'Busca e páginas de 100 no backend; 3D renderiza só quando algo muda e libera a VRAM', 'Logo original na entrada; dentro do app só o nome'] },
  { version: '0.12.0', notes: ['Catálogo lê x64v, x64w, update.rpf e todos os dlcpacks, com progresso real, erros por archive e cache', 'Pastas de dump no catálogo', 'Roupa sempre aparece no personagem (corpo do GTA ou manequim), com textura', 'Janela menor sem texto quebrado; entrada nova com emblema'] },
  { version: '0.11.0', notes: ['Setup do GTA V na primeira abertura e assinatura VELLUM nova', 'Explorer só com as roupas nativas do GTA V, por categoria, com prévia 3D ao clicar', 'Cloth Studio: categorias aparecem conforme importa, arrastar e soltar, ordem das texturas (a, b, c)'] },
  { version: '0.10.0', notes: ['Gun Animator só para animar; Arma e Export com Arma, Anexos, Efeitos e Brilhos, exportando junto as animações', 'Efeitos > Imagens aceitam objeto 3D girando (.glb/.gltf/.obj/.fbx/.ydr)', 'Cloth Studio em 3 colunas, peça no personagem por slot e luz de estúdio clara'] },
  { version: '0.9.0', notes: ['VELLUM Explorer: pastas, .rpf com as chaves do seu GTA5.exe, prévia 3D de .ydd/.ydr, texturas do .ytd, catálogo das roupas base, export .ydd/.ytd + .obj + UV', 'Cloth Studio: peças por gênero e slot, variações, Ctrl+J, print PNG, UV, edição de textura com live-sync, projeto e export add-on', 'Cloud Vault local: upload, busca, filtros, baixar, restaurar e excluir'] },
  { version: '0.8.0', notes: ['Timeline exportada: anexos animados viram objetos presos à arma no client.lua', 'Gizmo G/R/S nos anexos, gravando chave ao soltar', 'Outliner: arma, ossos, peças e anexos (renomear, ocultar, vincular ao osso)'] },
  { version: '0.7.2', notes: ['Timeline de keyframes: posição, rotação e escala por peça ou anexo, Play/Pause/Loop, FPS, Linear ou Ease-in-out'] },
  { version: '0.7.1', notes: ['Hub inicial com acesso rápido, projetos recentes e status do ambiente', 'Edit Mode: a câmera só gira com Alt; o clique fica para os vértices', 'Anexos aceitam modelo 3D .ydr, além de .glb, .gltf, .obj e .fbx'] },
  { version: '0.7.0', notes: ['Menu por categorias (Armas, Roupas) com atalhos', 'Visual mais limpo, sem brilhos e gradientes'] },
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

  return (
    <div className="flex min-h-full flex-col">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-sand/10 pb-4">
        <div className="flex flex-col gap-1">
          <Wordmark size="lg" sub="FiveM 3D & Asset Suite" />
          <p className="mt-3 font-mono text-[11px] text-sand/55">{me ? me.email : 'Carregando…'}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" onClick={() => void api.openSite('/painel')}>Painel no site</Button>
        </div>
      </header>
      <ErrorText>{error}</ErrorText>
      {notice ? <p role="status" className="mt-3 border-l-2 border-wine bg-wine/10 px-3 py-2 text-xs text-sand/75">{notice}</p> : null}

      <div className="grid flex-1 gap-6 py-5 lg:grid-cols-[minmax(0,1fr)_clamp(320px,28vw,460px)]">
        <section aria-labelledby="hub-tools" className="flex flex-col gap-2">
          <h2 id="hub-tools" className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">Acesso rápido</h2>
          <div className="grid gap-px border border-sand/10 bg-sand/10 sm:grid-cols-2">
            {TOOLS.map((t) => (
              <button
                key={t.route}
                type="button"
                disabled={t.soon}
                onClick={() => onOpen(t.route)}
                className="group flex min-h-24 flex-col gap-1.5 bg-black p-3 text-left transition-colors hover:bg-[#0d0507] disabled:cursor-default disabled:hover:bg-black"
              >
                <span className="flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.18em] text-sand/35">
                  {t.group}
                  {t.soon ? <span className="text-sand/35">em breve</span> : t.keys ? <kbd className="text-sand/35 group-hover:text-sand/55">{t.keys}</kbd> : null}
                </span>
                <span className="flex items-center gap-2 text-sm font-medium text-sand">
                  <span aria-hidden="true" className="h-3 w-px bg-wine transition-all group-hover:w-1 group-disabled:bg-sand/20" />
                  {t.name}
                </span>
                <span className="text-xs leading-relaxed text-sand/55">{t.text}</span>
              </button>
            ))}
          </div>

          <h2 className="mt-4 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">Novidades</h2>
          <div className="flex flex-col border border-sand/10">
            {NEWS.map((n) => (
              <div key={n.version} className="flex gap-4 border-b border-sand/10 px-3 py-2.5 last:border-0">
                <span className="w-12 shrink-0 font-mono text-xs text-sand/55">{n.version}</span>
                <ul className="flex flex-col gap-1 text-xs text-sand/75">
                  {n.notes.map((x) => <li key={x}>{x}</li>)}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="hub-recent" className="flex flex-col gap-2">
          <div className="mb-3 flex h-9 items-center justify-between gap-2 border border-sand/10 bg-ink-900 px-3 text-xs">
            <span className="text-sand/55">Licença</span>
            <span className="flex items-center gap-2">
              {me ? <Badge tone={me.plan === 'free' ? 'muted' : 'wine'}>{me.plan}</Badge> : null}
              {me?.plan === 'free' ? <Button onClick={onLicenses}>Ativar licença</Button> : null}
            </span>
          </div>
          <h2 id="hub-recent" className="font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">Projetos recentes</h2>
          <div className="flex flex-col border border-sand/10">
            {recent.length === 0 ? (
              <p className="px-3 py-6 text-xs text-sand/35">Nenhum projeto ainda. Salve um projeto no Gun Animator (Ctrl+S) e ele aparece aqui.</p>
            ) : recent.map((r) => (
              <div key={r.id} className="group flex items-center gap-3 border-b border-sand/10 px-3 py-2 last:border-0 hover:bg-sand/[0.03]">
                <span aria-hidden="true" className="size-1.5 bg-wine" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-mono text-xs text-sand">{r.name}</span>
                  <span className="text-[11px] text-sand/35">{r.tool === 'animator' ? 'Gun Animator' : 'Cloth Studio'} · {when(r.savedAt)}</span>
                </div>
                <button type="button" onClick={() => openRecent(r)} className="h-7 border border-sand/20 px-2.5 text-[11px] text-sand hover:border-sand/[0.38] hover:bg-wine/[0.18]">Abrir</button>
                <button
                  type="button"
                  aria-label={`Tirar ${r.name} da lista`}
                  onClick={() => { removeRecent(r.id); setRecent(listRecent()) }}
                  className="h-7 px-1.5 text-[11px] text-sand/35 opacity-0 hover:text-sand group-hover:opacity-100 focus:opacity-100"
                >
                  tirar
                </button>
              </div>
            ))}
          </div>
          <h2 className="mt-4 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55">Ambiente</h2>
          <dl className="flex flex-col border border-sand/10 text-xs">
            <div className="flex h-[30px] min-w-0 items-center gap-2 border-b border-sand/10 px-3">
              <dt className="w-32 shrink-0 text-sand/55">Pasta do GTA V</dt>
              <dd className="min-w-0 flex-1 truncate font-mono text-[11px] text-sand/75" title={gta || undefined}>{gta || 'não configurada'}</dd>
              <button type="button" onClick={() => void api.explorer.pickFolder('Pasta do GTA V').then((p) => { if (p) saveGta(p) })} className="h-6 shrink-0 whitespace-nowrap rounded-[2px] border border-sand/20 px-2 text-[11px] text-sand/75 hover:border-sand/[0.38]">Trocar</button>
            </div>
            <div className="flex h-[30px] min-w-0 items-center gap-2 border-b border-sand/10 px-3">
              <dt className="w-32 shrink-0 text-sand/55">Catálogo de roupas</dt>
              <dd className="min-w-0 flex-1 truncate font-mono text-[11px] tabular-nums text-sand/75">{catalog === null ? '…' : catalog ? `${catalog.toLocaleString('pt-BR')} peças` : 'não montado'}</dd>
              <button type="button" onClick={() => onOpen('asset-explorer')} className="h-6 shrink-0 whitespace-nowrap rounded-[2px] border border-sand/20 px-2 text-[11px] text-sand/75 hover:border-sand/[0.38]">Abrir</button>
            </div>
            <div className="flex h-[30px] min-w-0 items-center gap-2 border-b border-sand/10 px-3">
              <dt className="w-32 shrink-0 text-sand/55">Workspace</dt>
              <dd className="min-w-0 flex-1 truncate font-mono text-[11px] text-sand/75" title={WORKSPACE_DIR}>{WORKSPACE_DIR}</dd>
              <button type="button" onClick={() => void api.openWorkspace()} className="h-6 shrink-0 whitespace-nowrap rounded-[2px] border border-sand/20 px-2 text-[11px] text-sand/75 hover:border-sand/[0.38]">Abrir</button>
            </div>
            <div className="flex h-[30px] min-w-0 items-center gap-2 px-3">
              <dt className="w-32 shrink-0 text-sand/55">Cloud Vault</dt>
              <dd className="min-w-0 flex-1 truncate font-mono text-[11px] tabular-nums text-sand/75">{vaultCount === null ? '…' : `${vaultCount} ${vaultCount === 1 ? 'item' : 'itens'} neste PC`}</dd>
              <button type="button" onClick={() => onOpen('vault')} className="h-6 shrink-0 whitespace-nowrap rounded-[2px] border border-sand/20 px-2 text-[11px] text-sand/75 hover:border-sand/[0.38]">Abrir</button>
            </div>
          </dl>
        </section>
      </div>

      <footer aria-label="Status do ambiente" className="-mx-4 -mb-4 mt-auto flex flex-wrap items-center gap-x-6 gap-y-1 border-t border-sand/10 bg-ink-900 px-4 py-1.5 font-mono text-[11px] text-sand/55">
        <span className="flex items-center gap-2">
          <span aria-hidden="true" className={`size-1.5 ${gta ? 'bg-sand/70' : 'bg-wine'}`} />
          GTA V:
          {editingGta ? (
            <form onSubmit={(e) => { e.preventDefault(); saveGta(new FormData(e.currentTarget).get('gta')?.toString() ?? '') }} className="flex items-center gap-1">
              <input
                name="gta"
                defaultValue={gta}
                autoFocus
                placeholder="Cole o caminho da pasta do GTA V"
                aria-label="Pasta do GTA V"
                className="h-5 w-80 border border-sand/20 bg-black px-1.5 text-[11px] text-sand outline-none focus:border-sand"
              />
              <button type="submit" className="text-sand hover:text-sand">ok</button>
              <button type="button" onClick={() => setEditingGta(false)} className="text-sand/35 hover:text-sand">cancelar</button>
            </form>
          ) : (
            <button type="button" onClick={() => void api.explorer.pickFolder('Pasta do GTA V').then((p) => { if (p) saveGta(p) }).catch(() => setEditingGta(true))} className="text-sand/75 underline-offset-2 hover:underline">
              {gta ? gta : 'não configurado'}
            </button>
          )}
          {gta && !looksLikeGtaPath(gta) ? <span className="text-sand">caminho estranho</span> : null}
        </span>
        <span>Workspace: <span className="text-sand/75">{WORKSPACE_DIR}</span></span>
        <span className="flex items-center gap-2"><span aria-hidden="true" className="size-1.5 bg-sand/20" />Cloud Vault: <span className="text-sand/75">local neste PC</span></span>
        {me ? <span className="ml-auto">{me.device.name || 'este PC'}</span> : null}
      </footer>
    </div>
  )
}
