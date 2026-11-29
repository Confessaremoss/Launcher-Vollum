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
  { route: 'vault', group: 'Cloud Vault', name: 'Cloud Vault', text: 'Guardar e restaurar projetos, texturas e packs.', keys: 'Ctrl 7' },
]

const NEWS = [
  { version: '0.36.0', notes: ['Badge único e compacto: moedinha V + saldo (∞ TOKENS no PRO)', 'Custo em todos os botões de exportar, inclusive Tattoo (EXPORTAR · 25 TOKENS / ∞ PRO)', 'Keys do admin: uso único ou vários usos, tokens ∞ ou saldo definido, prazo para resgatar e bloqueio', 'FREE com tokens ∞ continua com marca d’água e sem recursos PRO'] },
  { version: '0.35.0', notes: ['FREE: tokens só com key grátis (/key no Discord), presa ao PC para sempre; uma por PC e por conta', 'Moedinha com o saldo real (sincroniza com o servidor a cada 60 s)', 'Admin: tokens, ban de HWID, gestão de admins e auditoria no painel do site', 'PRO Shield: escrow_ignore antigo com stream/ não passa mais; fx_version forçado para cerulean'] },
  { version: '0.34.1', notes: ['Cloth Studio: saldo de tokens com moedinha no topo'] },
  { version: '0.34.0', notes: ['Tokens FREE: textura/handling 10, roupa 15, arma 20, veículo 25; PRO ilimitado', 'Custo em todos os botões de exportar, saldo sempre visível e bloqueio quando falta token', 'Débito só depois do arquivo pronto, com Idempotency-Key e extrato imutável em Licenças', 'Blindagem 32+, _hi.yft e live-sync PSD conferidos no servidor (PRO)'] },
  { version: '0.33.0', notes: ['PRO Shield (exclusivo KEY PRO): pacote só com o que o FiveM usa, fxmanifest pronto para o Cfx Escrow (lua54, escrow_ignore restrito), sem caminhos locais e com SHA256SUMS.txt', 'Recursos .ydr/.ydd/.ytd/.yft não são alterados pela proteção (sem risco de crash)'] },
  { version: '0.32.0', notes: ['Handling Lab no layout da referência: topo com tour, coluna de parâmetros fixa, 4 métricas e grade 2×2 de cartões', 'Mostradores com escala, marchas numeradas no gráfico de força, rótulos sem sobreposição e drag race com raias'] },
  { version: '0.31.0', notes: ['Handling Lab: pista 3D removida; telemetria analítica que recalcula ao arrastar (final, 0–100, 1/4 de milha, volta)', 'Gráficos de força na roda × arrasto e velocidade × distância, arrancada animada e drag race de 1000 m', 'Classes base SPORT/SUPER/MUSCLE/OFFROAD/SEDAN, Stock/Fully upgraded/Reset e importação de handling.meta'] },
  { version: '0.30.0', notes: ['Planos FREE (100 tokens a cada 30 dias, exportações com marca d’água VELLUM) e PRO (ilimitado, sem marca)', 'Blindagem: _hi.yft recebe as mesmas remoções e vidros; script de servidor valida entidade, distância, arma, taxa e dano real', 'Handling: carro não gira sozinho; volante volta ao centro e o escorregão some sem freio de mão', 'Sidecar com teste de round-trip (.ytd/.yft) no CI'] },
  { version: '0.29.0', notes: ['Nova aba Tatuagens: Criador de Tatuagens com manequins intactos, clique no corpo e pacote FiveM (.ytd DXT5, PedDecorationCollection, fxmanifest e configs qb/esx/rcore/illenium)', 'Handling: física refeita (aderência por deriva, câmbio com corte, transferência de peso) e câmeras C: perseguição, capô, lateral, livre', 'Pista com faixas, marcas 0/100/200/400 m e slalom'] },
  { version: '0.28.0', notes: ['Manequim masculino usado 100% intacto (sem cortes nem preenchimento)', '.ytd: só as texturas trocadas são regravadas, com mipmaps e DXT1/DXT5/BC7; as outras mantêm os bytes originais', 'Nova aba Handling em Carros: editor + pista de testes com telemetria e testes automáticos'] },
  { version: '0.27.0', notes: ['Manequim masculino oficial (OBJ com cabeça, sem short, quadril liso)', 'Blindagem de 1 a 128 tiros por vidro com script FiveM no pacote', 'Aba Handling: editar handling.meta, presets, km/h, copiar XML e pacote FiveM'] },
  { version: '0.26.0', notes: ['Vehicle Editor grava o .yft: remover logos/peças em todos os LODs e blindar vidros (IDs 120/122/123)', 'Isolar, focar (F) e marcar no 3D; checklist de exportação', 'Texture Studio com UV1 (livery) e UV0, template UV 2048x2048'] },
  { version: '0.25.0', notes: ['Arquivos soltos (.yft, .ydd, .ytd com RSC7) agora são descomprimidos: carros e .ytd importados abrem', 'Vehicle Editor aceita pasta do resource; aviso claro para arquivo criptografado (CFX Escrow)', 'Manequim: short removido mesmo quando é malha separada'] },
  { version: '0.24.0', notes: ['Carros: Vehicle Editor (lê .yft, .ytd, .meta ou .zip; hierarquia, rodas e vidros, seleção no 3D)', 'Carros: Texture Studio com UV real por slot, livery no 3D, Baixar UVMap e .ytd novo', 'Manequim próprio: carregue seu .obj/.glb no Estúdio (fica só neste PC)'] },
  { version: '0.23.0', notes: ['Manequim feminino com o corpo do jogo: head_045, braços, lowr_010 e feet_001'] },
  { version: '0.22.0', notes: ['Manequim masculino com pernas e pés do jogo (lowr_014 sem o short, feet_001) e quadril liso', 'Calça ou sapato vestido esconde a parte do manequim'] },
  { version: '0.21.0', notes: ['Texturas das roupas pelo BCnEncoder e PNG opaco: fim das peças pretas', 'Peças sem .ytd usam a textura embutida no .ydd; sem textura ficam cinza-claro', 'Planos auxiliares (quadrados pretos) removidos; galeria mostra o pacote de cada peça', 'Manequim cru: sem calça e sem sapato base, pernas e pés lisos'] },
  { version: '0.20.0', notes: ['Conta, Licenças e Dispositivos com seções e tabelas no padrão do design system', 'Meus arquivos: filtros sem quebra, cards com prévia e ações em ícone', 'Barra lateral com ícones finos; sliders, toggles e abas novos'] },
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
                  className="group flex min-h-[104px] flex-col gap-1.5 rounded-none border border-sand/10 bg-ink-900 p-3.5 text-left transition-colors duration-150 hover:border-sand/30 hover:shadow-[inset_0_-1px_0_#800020] disabled:cursor-default disabled:opacity-40">
                  <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/35">
                    <Icon name={routeIcon(t.route)} className="h-3.5 w-3.5 text-sand/55" />
                    <span className="min-w-0 flex-1 truncate">{t.group}</span>
                    {t.keys ? <kbd className="inline-flex h-4 shrink-0 items-center whitespace-nowrap rounded-[2px] border border-sand/20 px-1.5 font-mono text-[10px] normal-case tracking-wide text-sand/75">{t.keys}</kbd> : null}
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
            <button type="button" onClick={() => void api.openSite('/painel')} title="Painel no site" aria-label="Painel no site" className={btn('secondary', 'icon')}><Icon name="external" className="h-3.5 w-3.5" /></button>
          </div>

          <section aria-label="Projetos recentes" className="flex flex-col">
            <SectionTitle>Projetos recentes</SectionTitle>
            <div className="flex flex-col">
              {recent.length === 0 ? (
                <p className="py-4 text-xs text-sand/35">Nenhum projeto ainda. Salve um projeto no Gun Animator ou no Cloth Studio e ele aparece aqui.</p>
              ) : recent.map((r) => (
                <div key={r.id} className="group flex min-h-[44px] items-center gap-3 border-b border-sand/10 py-1.5 last:border-0">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-[2px] border border-sand/10 bg-ink-900 text-sand/55">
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
                        className="h-6 min-w-0 flex-1 rounded-[2px] border border-sand/20 bg-ink-800 px-1.5 font-mono text-[11px] text-sand outline-none focus:border-sand" />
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
