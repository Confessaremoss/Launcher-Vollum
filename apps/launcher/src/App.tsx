import { useCallback, useEffect, useState } from 'react'
import { api, type BuildInfo } from './api'
import { ACCOUNT_NAVIGATION, WORKSPACE_NAVIGATION, type AppTab, type WorkspaceTab } from './app/navigation/modules'
import { ComingSoon } from './app/workspace/ComingSoon'
import { Account } from './screens/Account'
import { Devices } from './screens/Devices'
import { Licenses } from './screens/Licenses'
import { Login } from './screens/Login'
import { Overview } from './screens/Overview'
import { Splash } from './Splash'
import { MetaInventory } from './screens/MetaInventory'
import { TextureLab } from './screens/TextureLab'
import { Studio } from './screens/Studio'
import { AssetExplorerWorkspace } from './modules/asset-explorer/AssetExplorerWorkspace'
import { ClothingWorkspace } from './modules/clothing/ClothingWorkspace'
import { WeaponsWorkspace } from './modules/weapons/WeaponsWorkspace'

export function App() {
  const [stage, setStage] = useState<'loading' | 'login' | 'app'>('loading')
  const [tab, setTab] = useState<AppTab>('overview')
  const [build, setBuild] = useState<BuildInfo | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [splash, setSplash] = useState(true)
  const endSplash = useCallback(() => setSplash(false), [])

  useEffect(() => {
    api.buildInfo().then(setBuild, () => undefined)
  }, [])

  useEffect(() => {
    api.sessionRestore().then((ok) => setStage(ok ? 'app' : 'login'), () => setStage('login'))
  }, [])

  const onSessionLost = useCallback(() => setStage('login'), [])
  const onLoggedIn = useCallback(() => setStage('app'), [])

  const banner = build?.testMode ? (
    <div className="bg-wine px-4 py-1 text-center font-mono text-[11px] text-sand">
      Modo de teste · servidores locais ({build.siteUrl})
    </div>
  ) : null

  const overlay = splash ? <Splash onDone={endSplash} /> : null
  if (stage === 'loading') return <div className="h-full bg-black">{overlay}</div>
  if (stage === 'login') {
    return (
      <div className="flex h-full flex-col">
        {overlay}
        {banner}
        <div className="flex-1"><Login onDone={onLoggedIn} /></div>
      </div>
    )
  }

  const renderNavItem = (id: AppTab, label: string) => (
    <button
      key={id}
      type="button"
      onClick={() => setTab(id)}
      aria-current={tab === id ? 'page' : undefined}
      className={`relative flex items-center rounded-md px-3 py-2 text-left text-sm transition-colors ${tab === id ? 'bg-wine/20 text-sand' : 'text-ink/60 hover:bg-sand/5 hover:text-sand'}`}
    >
      {tab === id ? <span aria-hidden="true" className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded bg-sand" /> : null}
      {label}
    </button>
  )

  const isWeaponWorkspace = tab === 'weapons' || tab === 'animator'
  const workspaceTab = tab as WorkspaceTab

  return (
    <div className="flex h-full flex-col">
      {overlay}
      {banner}
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-56 shrink-0 flex-col gap-1 overflow-y-auto border-r border-sand/10 bg-[linear-gradient(180deg,rgb(128_0_32/0.16),rgb(0_0_0/0.9)_40%)] p-5">
          <div className="mb-8 flex items-center gap-2.5">
            <img src="/brand/vellum-logo.png" alt="" aria-hidden="true" className="h-6 w-auto drop-shadow-[0_0_10px_rgb(128_0_32/0.55)]" />
            <span className="text-[15px] font-black tracking-[0.28em] text-sand">VELLUM</span>
          </div>
          <nav aria-label="Workspaces" className="flex flex-col gap-1">
            {WORKSPACE_NAVIGATION.map((group) => (
              <div key={group.title ?? 'top'} className="flex flex-col gap-0.5">
                {group.title ? <p className="mb-1 mt-5 px-3 text-xs font-medium text-sand/45">{group.title}</p> : null}
                {group.items.map(({ id, label }) => renderNavItem(id, label))}
              </div>
            ))}
          </nav>
          <p className="mb-1 mt-5 px-3 text-xs font-medium text-sand/45">Sua conta</p>
          <nav aria-label="Conta" className="flex flex-col gap-1">
            {ACCOUNT_NAVIGATION.map(({ id, label }) => renderNavItem(id, label))}
          </nav>
          <button
            type="button"
            onClick={async () => { await api.logout(); setStage('login') }}
            className="mt-auto rounded-md px-3 py-2 text-left text-sm text-ink/50 hover:bg-sand/5 hover:text-sand"
          >
            Sair
          </button>
        </aside>

        <div className="relative min-w-0 flex-1">
          {/* Um único editor montado preserva modelo e projeto ao alternar entre Armas e Animator. */}
          <div className={isWeaponWorkspace ? 'absolute inset-0' : 'hidden'}>
            <WeaponsWorkspace active={isWeaponWorkspace} />
          </div>
          <div className={tab === 'texture' ? 'absolute inset-0' : 'hidden'}>
            <TextureLab active={tab === 'texture'} onAnimator={() => setTab('animator')} />
          </div>
          {!isWeaponWorkspace && tab !== 'texture' ? (
            <main className="relative h-full overflow-y-auto p-10">
              <div aria-hidden="true" className="pointer-events-none absolute right-0 top-0 h-72 w-[520px] rounded-full bg-wine/15 blur-[120px]" />
              <div className="relative">
                {tab === 'overview' && <Overview key={refresh} onSessionLost={onSessionLost} onLicenses={() => setTab('licenses')} onAnimator={() => setTab('animator')} />}
                {tab === 'meta' && <MetaInventory onAnimator={() => setTab('animator')} />}
                {tab === 'vault' && <Studio tab={tab} />}
                {tab === 'clothing' && <ClothingWorkspace />}
                {tab === 'asset-explorer' && <AssetExplorerWorkspace />}
                {tab === 'account' && <Account onSessionLost={onSessionLost} />}
                {tab === 'licenses' && <Licenses onSessionLost={onSessionLost} onChanged={() => setRefresh((n) => n + 1)} />}
                {tab === 'devices' && <Devices onSessionLost={onSessionLost} />}
              </div>
            </main>
          ) : null}
        </div>
      </div>
    </div>
  )
}
