import { useEffect, useRef, useState } from 'react'
import { Wordmark } from '../ui'
import { Icon, routeIcon } from './icons'
import { getGtaPath } from './environment'
import { Account } from '../screens/Account'
import { Devices } from '../screens/Devices'
import { Licenses } from '../screens/Licenses'
import { MetaInventory } from '../screens/MetaInventory'
import { Overview } from '../screens/Overview'
import { VaultModule } from '../modules/vault/VaultModule'
import { TextureLab } from '../screens/TextureLab'
import { AssetExplorerModule } from '../modules/asset-explorer/AssetExplorerModule'
import { ClothingModule } from '../modules/clothing/ClothingModule'
import { VehicleEditor } from '../modules/vehicle/VehicleEditor'
import { TextureStudio } from '../modules/vehicle/TextureStudio'
import { HandlingLab } from '../modules/handling/HandlingLab'
import { TattooModule } from '../modules/tattoo/TattooModule'
import { refreshTokens } from '../api'
import { PlanBadge, TokenStatus, UpgradeModal, isPro, useTokenSync, useTokens } from './plan'
import { DISPLAY_VERSION } from './version'
import { LanguageSelect } from '../i18n/LanguageSelect'
import { WeaponPackScreen } from '../modules/packs/WeaponPackScreen'
import { PlushPackScreen } from '../modules/packs/PlushPackScreen'
import { GunAnimatorModule } from '../modules/gun-animator/GunAnimatorModule'
import { WeaponsModule, type WeaponsTool } from '../modules/weapons/WeaponsModule'
import { ACCOUNT_TOOLS, CATEGORIES, routeAllowed, type AppRoute, type NavTool } from './moduleRegistry'
import { tr } from '../i18n'

type Props = {
  onSessionLost: () => void
  onLogout: () => void
  onLicensesChanged: () => void
  refresh: number
}

const OPEN_KEY = 'vellum.nav.open'

function loadOpen(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(OPEN_KEY) ?? '{}') as Record<string, boolean>
  } catch {
    return {}
  }
}

export function AppShell({ onSessionLost, onLogout, onLicensesChanged, refresh }: Props) {
  useTokenSync()
  // Sem plano confirmado pelo servidor conta como FREE (fail-closed).
  const paid = isPro(useTokens())
  const paidRef = useRef(paid)
  paidRef.current = paid
  const [route, setRouteRaw] = useState<AppRoute>('overview')
  /** Abre a ferramenta; no FREE, ferramenta PRO abre o aviso de upgrade em vez da tela. */
  const setRoute = (r: AppRoute) => {
    if (!routeAllowed(r, paidRef.current)) {
      window.dispatchEvent(new CustomEvent('vellum:upgrade', { detail: 'recurso_pro' }))
      return
    }
    setRouteRaw(r)
  }
  // Plano caiu (licença venceu/bloqueada) com uma ferramenta PRO aberta: volta para o início.
  useEffect(() => { if (!routeAllowed(route, paid)) setRouteRaw('overview') }, [route, paid])
  const weaponsTool: WeaponsTool = route === 'texture' || route === 'meta' ? route : 'weapons'
  const weaponsArea = route === 'weapons' || route === 'texture' || route === 'meta'
  const editorActive = route === 'weapons' || route === 'animator'

  const [open, setOpen] = useState<Record<string, boolean>>(() => ({ armas: true, roupas: true, ...loadOpen() }))
  const toggle = (id: string) =>
    setOpen((o) => {
      const next = { ...o, [id]: !o[id] }
      try { localStorage.setItem(OPEN_KEY, JSON.stringify(next)) } catch { /* sem armazenamento: só não lembra */ }
      return next
    })

  // Até 1240px a barra vira um trilho de 44px (abre no hover); Ctrl+B fixa aberta ou fechada.
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 1240px)').matches)
  const [pinned, setPinned] = useState<boolean | null>(null)
  const [hover, setHover] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1240px)')
    const on = () => setNarrow(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  const collapsed = pinned === null ? narrow : !pinned

  // Ctrl+1..7 abre as ferramentas direto; Ctrl+B recolhe/expande a barra.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || e.shiftKey || e.altKey) return
      if (e.key.toLowerCase() === 'b') {
        e.preventDefault()
        setPinned((p) => !(p === null ? !window.matchMedia('(max-width: 1240px)').matches : p))
        return
      }
      const tool = CATEGORIES.flatMap((c) => c.tools).find((t) => t.shortcut === e.key)
      if (tool && !tool.soon) {
        e.preventDefault()
        setRoute(tool.route)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const isActive = (r: AppRoute) => route === r
  const toolButton = (t: NavTool, indent = true) => (
    <button
      key={`${t.route}:${t.label}`}
      type="button"
      disabled={t.soon}
      onClick={() => setRoute(t.route)}
      title={t.shortcut && !t.soon ? `${t.label} · Ctrl ${t.shortcut}` : t.label}
      aria-current={isActive(t.route) && !t.soon ? "page" : undefined}
      className={`group flex h-[30px] min-w-0 items-center gap-2 whitespace-nowrap text-left text-xs transition-colors ${indent ? 'pl-4 pr-2' : 'px-2.5'} ${
        isActive(t.route) && !t.soon ? 'bg-wine/[0.18] text-sand shadow-[inset_2px_0_0_#FFFFFF]' : 'text-sand/55 hover:bg-sand/5 hover:text-sand'
      } disabled:cursor-default disabled:text-sand/35 disabled:hover:bg-transparent`}
    >
      <Icon name={routeIcon(t.route, t.label)} className="h-3.5 w-3.5" />
      <span className="min-w-0 flex-1 truncate">{t.label}</span>
      {t.soon ? <span className="shrink-0 font-mono text-[10px] text-sand/35">{tr('em breve')}</span> : !routeAllowed(t.route, paid) ? (
        <span className="shrink-0 vl-cut-sm border border-wine px-1 font-mono text-[10px] text-sand" title={tr('Exclusivo do plano PRO')}>{tr('PRO')}</span>
      ) : t.shortcut ? (
        <kbd className="hidden shrink-0 font-mono text-[10px] text-sand/35 group-hover:text-sand/55 min-[1441px]:inline">{tr('Ctrl')}{' '}{t.shortcut}</kbd>
      ) : null}
    </button>
  )

  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-0 flex-1">
        <div className={collapsed ? 'relative w-11 shrink-0' : 'contents'} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
        {collapsed && !hover ? (
          <nav aria-label={tr('Ferramentas')} className="flex h-full w-11 flex-col items-center overflow-y-auto border-r border-sand/10 bg-black py-2">
            {([[{ route: 'overview', label: tr('Início') }], ...CATEGORIES.map((c) => c.tools), ACCOUNT_TOOLS] as NavTool[][]).map((group, gi) => (
              <div key={gi} className={`flex w-full flex-col items-center gap-0.5 ${gi ? 'mt-2 border-t border-sand/10 pt-2' : ''}`}>
                {group.map((t) => (
                  <button key={`${t.route}:${t.label}`} type="button" disabled={t.soon} onClick={() => setRoute(t.route)}
                    title={t.soon ? `${t.label} (em breve)` : t.shortcut ? `${t.label} · Ctrl ${t.shortcut}` : t.label} aria-label={t.label}
                    className={`grid h-[30px] w-11 shrink-0 place-items-center transition-colors ${isActive(t.route) && !t.soon ? 'bg-wine/[0.18] text-sand shadow-[inset_2px_0_0_#FFFFFF]' : 'text-sand/55 hover:text-sand'} disabled:text-sand/[0.15]`}>
                    <Icon name={routeIcon(t.route, t.label)} />
                  </button>
                ))}
              </div>
            ))}
            <button type="button" onClick={onLogout} title={tr('Sair')} aria-label={tr('Sair')} className="mt-auto grid h-[30px] w-11 place-items-center text-sand/55 hover:text-sand">
              <Icon name="logout" />
            </button>
          </nav>
        ) : (
        <aside className={`flex shrink-0 flex-col overflow-y-auto border-r border-sand/10 bg-black ${collapsed ? 'absolute inset-y-0 left-0 z-40 w-52' : 'w-[clamp(168px,10.8vw,208px)]'}`}>
          <div className="flex h-11 items-center gap-2 border-b border-sand/10 px-3">
            <Wordmark />
            <LanguageSelect className="ml-auto" />
          </div>
          <div className="border-b border-sand/10 px-2.5 py-2"><PlanBadge onClick={() => setRoute('licenses')} /></div>
          <nav aria-label={tr('Ferramentas')} className="flex flex-col py-2">
            {toolButton({ route: 'overview', label: tr('Início') }, false)}
            {CATEGORIES.map((c) => {
              const expanded = open[c.id] ?? false
              const has = c.tools.some((t) => !t.soon && isActive(t.route))
              return (
                <div key={c.id} className="mt-2 flex flex-col">
                  <button
                    type="button"
                    onClick={() => toggle(c.id)}
                    aria-expanded={expanded}
                    className="flex h-7 items-center gap-1.5 px-2.5 text-left font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55 hover:text-sand"
                  >
                    <svg viewBox="0 0 10 10" aria-hidden="true" className={`size-2.5 transition-transform ${expanded ? 'rotate-90' : ''}`}><path d="M3 1.5 7 5 3 8.5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
                    {c.label}
                    {!expanded && has ? <span aria-hidden="true" className="ml-auto size-1.5 bg-wine" /> : null}
                  </button>
                  {expanded ? c.tools.map((t) => toolButton(t)) : null}
                </div>
              )
            })}
            <p className="mt-4 flex h-7 items-center border-t border-sand/10 px-2.5 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/35">{tr('Sua conta')}</p>
            {ACCOUNT_TOOLS.map((t) => toolButton(t, false))}
          </nav>
          <button
            type="button"
            onClick={onLogout}
            className="mt-auto flex h-9 items-center gap-2 border-t border-sand/10 px-2.5 text-left text-xs text-sand/55 hover:bg-sand/5 hover:text-sand"
          >
            <Icon name="logout" className="h-3.5 w-3.5" />
            {tr('Sair')}</button>
        </aside>
        )}
        </div>
        <div className="relative min-w-0 flex-1">
          {weaponsArea ? <WeaponsModule active={weaponsTool} onSelect={setRoute} /> : null}
          <div className={weaponsArea ? 'absolute inset-x-0 bottom-0 top-11' : 'absolute inset-0'}>
            <div className={editorActive ? 'absolute inset-0' : 'hidden'}>
              <GunAnimatorModule active={editorActive} focus={route === 'weapons' ? 'weapon' : 'animate'} />
            </div>
            <div className={route === 'texture' ? 'absolute inset-0' : 'hidden'}>
              <TextureLab active={route === 'texture'} onAnimator={() => setRoute('animator')} />
            </div>
            {route === 'meta' ? (
              <main className="h-full overflow-y-auto p-4">
                <MetaInventory onAnimator={() => setRoute('animator')} />
              </main>
            ) : null}
            {route === 'overview' ? (
              <main className="relative flex h-full flex-col overflow-y-auto">
                <Overview key={refresh} onSessionLost={onSessionLost} onLicenses={() => setRoute('licenses')} onOpen={setRoute} />
              </main>
            ) : null}
            {route === 'clothing' ? <ClothingModule /> : null}
            {route === 'asset-explorer' ? <AssetExplorerModule /> : null}
            {route === 'vehicle' ? <VehicleEditor onOpen={setRoute} /> : null}
            {route === 'livery' ? <TextureStudio onOpen={setRoute} /> : null}
            {route === 'handling' ? <HandlingLab /> : null}
            {route === 'tattoo' ? <TattooModule /> : null}
            {route === 'weapon-pack' ? <WeaponPackScreen /> : null}
            {route === 'plush' ? <PlushPackScreen /> : null}
            {route === 'vault' ? <VaultModule onOpen={setRoute} /> : null}
            {route === 'account' ? <main className="h-full overflow-y-auto"><Account onSessionLost={onSessionLost} onLogout={onLogout} /></main> : null}
            {route === 'licenses' ? (
              <main className="h-full overflow-y-auto">
                <Licenses onSessionLost={onSessionLost} onChanged={() => { onLicensesChanged(); void refreshTokens() }} />
              </main>
            ) : null}
            {route === 'devices' ? <main className="h-full overflow-y-auto"><Devices onSessionLost={onSessionLost} /></main> : null}
          </div>
        </div>
      </div>
      <StatusBar />
      <UpgradeModal onLicenses={() => setRoute('licenses')} />
    </div>
  )
}

/** Barra de status (24px): ponto e pasta do GTA V; versão só acima de 1240px. */
function StatusBar() {
  const [gta, setGta] = useState(getGtaPath)
  useEffect(() => {
    const on = () => setGta(getGtaPath())
    window.addEventListener('storage', on)
    window.addEventListener('focus', on)
    const t = window.setInterval(on, 3000)
    return () => { window.removeEventListener('storage', on); window.removeEventListener('focus', on); window.clearInterval(t) }
  }, [])
  return (
    <footer className="flex h-6 shrink-0 items-center gap-3 border-t border-sand/10 bg-black px-3 font-mono text-[10px] text-sand/55">
      <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 ${gta ? 'bg-sand' : 'bg-wine'}`} />
      <span className="min-w-0 truncate" title={gta || tr('Pasta do GTA V não configurada')}>{gta || tr('GTA V não configurado')}</span>
      <TokenStatus />
      <span className="shrink-0 whitespace-nowrap tabular-nums max-[1240px]:hidden">{tr('VELLUM')}{' '}{DISPLAY_VERSION}</span>
    </footer>
  )
}
