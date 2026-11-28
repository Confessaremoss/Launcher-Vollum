import { useEffect, useState } from 'react'
import { Wordmark } from '../ui'
import { Account } from '../screens/Account'
import { Devices } from '../screens/Devices'
import { Licenses } from '../screens/Licenses'
import { MetaInventory } from '../screens/MetaInventory'
import { Overview } from '../screens/Overview'
import { VaultModule } from '../modules/vault/VaultModule'
import { TextureLab } from '../screens/TextureLab'
import { AssetExplorerModule } from '../modules/asset-explorer/AssetExplorerModule'
import { ClothingModule } from '../modules/clothing/ClothingModule'
import { GunAnimatorModule } from '../modules/gun-animator/GunAnimatorModule'
import { WeaponsModule, type WeaponsTool } from '../modules/weapons/WeaponsModule'
import { ACCOUNT_TOOLS, CATEGORIES, type AppRoute, type NavTool } from './moduleRegistry'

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
  const [route, setRoute] = useState<AppRoute>('overview')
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
      aria-current={isActive(t.route) && !t.soon ? "page" : undefined}
      className={`group flex h-7 min-w-0 items-center justify-between gap-2 whitespace-nowrap border-l-2 text-left text-xs transition-colors ${indent ? 'pl-5 pr-2' : 'px-2.5'} ${
        isActive(t.route) && !t.soon ? "border-wine bg-wine/20 text-sand" : 'border-transparent text-sand/60 hover:bg-sand/5 hover:text-sand'
      } disabled:cursor-default disabled:text-sand/25 disabled:hover:bg-transparent`}
    >
      <span className="min-w-0 truncate">{t.label}</span>
      {t.soon ? <span className="text-[10px] text-sand/30">em preparação</span> : t.shortcut ? (
        <kbd className="hidden shrink-0 font-mono text-[10px] text-sand/30 group-hover:text-sand/50 min-[1441px]:inline">Ctrl {t.shortcut}</kbd>
      ) : null}
    </button>
  )

  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-0 flex-1">
        <div className={collapsed ? 'relative w-11 shrink-0' : 'contents'} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
        {collapsed && !hover ? (
          <nav aria-label="Ferramentas" className="flex h-full w-11 flex-col items-center gap-0.5 overflow-y-auto border-r border-sand/10 bg-black py-2">
            {[{ route: 'overview' as AppRoute, label: 'Início' }, ...CATEGORIES.flatMap((c) => c.tools.filter((t) => !t.soon)), ...ACCOUNT_TOOLS].map((t) => (
              <button key={`${t.route}:${t.label}`} type="button" onClick={() => setRoute(t.route)} title={t.label} aria-label={t.label}
                className={`h-7 w-9 shrink-0 whitespace-nowrap font-mono text-[10px] uppercase ${isActive(t.route) ? 'bg-wine/[0.18] text-sand shadow-[inset_2px_0_0_#800020]' : 'text-sand/55 hover:text-sand'}`}>
                {t.label.split(/[\s&]+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2)}
              </button>
            ))}
          </nav>
        ) : (
        <aside className={`flex shrink-0 flex-col overflow-y-auto border-r border-sand/10 bg-black ${collapsed ? 'absolute inset-y-0 left-0 z-40 w-52' : 'w-[clamp(10.5rem,15vw,13rem)]'}`}>
          <div className="flex h-11 items-center gap-2 border-b border-sand/10 px-3">
            <Wordmark />
          </div>
          <nav aria-label="Ferramentas" className="flex flex-col py-2">
            {toolButton({ route: 'overview', label: 'Início' }, false)}
            {CATEGORIES.map((c) => {
              const expanded = open[c.id] ?? false
              const has = c.tools.some((t) => !t.soon && isActive(t.route))
              return (
                <div key={c.id} className="mt-2 flex flex-col">
                  <button
                    type="button"
                    onClick={() => toggle(c.id)}
                    aria-expanded={expanded}
                    className="flex h-7 items-center gap-1.5 px-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-sand/55 hover:text-sand"
                  >
                    <svg viewBox="0 0 10 10" aria-hidden="true" className={`size-2.5 transition-transform ${expanded ? 'rotate-90' : ''}`}><path d="M3 1.5 7 5 3 8.5" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
                    {c.label}
                    {!expanded && has ? <span aria-hidden="true" className="ml-auto size-1.5 bg-wine" /> : null}
                  </button>
                  {expanded ? c.tools.map((t) => toolButton(t)) : null}
                </div>
              )
            })}
            <p className="mt-4 px-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-sand/35">Sua conta</p>
            {ACCOUNT_TOOLS.map((t) => toolButton(t, false))}
          </nav>
          <button
            type="button"
            onClick={onLogout}
            className="mt-auto h-9 border-t border-sand/10 px-2.5 text-left text-xs text-sand/50 hover:bg-sand/5 hover:text-sand"
          >
            Sair
          </button>
        </aside>
        )}
        </div>
        <div className="relative min-w-0 flex-1">
          {weaponsArea ? <WeaponsModule active={weaponsTool} onSelect={setRoute} /> : null}
          <div className={weaponsArea ? 'absolute inset-x-0 bottom-0 top-12' : 'absolute inset-0'}>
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
              <main className="relative flex h-full flex-col overflow-y-auto p-4">
                <Overview key={refresh} onSessionLost={onSessionLost} onLicenses={() => setRoute('licenses')} onOpen={setRoute} />
              </main>
            ) : null}
            {route === 'clothing' ? <ClothingModule /> : null}
            {route === 'asset-explorer' ? <AssetExplorerModule /> : null}
            {route === 'vault' ? <VaultModule onOpen={setRoute} /> : null}
            {route === 'account' ? <main className="h-full overflow-y-auto p-4"><Account onSessionLost={onSessionLost} /></main> : null}
            {route === 'licenses' ? (
              <main className="h-full overflow-y-auto p-4">
                <Licenses onSessionLost={onSessionLost} onChanged={onLicensesChanged} />
              </main>
            ) : null}
            {route === 'devices' ? <main className="h-full overflow-y-auto p-4"><Devices onSessionLost={onSessionLost} /></main> : null}
          </div>
        </div>
      </div>
    </div>
  )
}
