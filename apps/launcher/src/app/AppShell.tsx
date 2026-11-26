import { useState } from 'react'
import { Account } from '../screens/Account'
import { Devices } from '../screens/Devices'
import { Licenses } from '../screens/Licenses'
import { MetaInventory } from '../screens/MetaInventory'
import { Overview } from '../screens/Overview'
import { Studio } from '../screens/Studio'
import { TextureLab } from '../screens/TextureLab'
import { AssetExplorerModule } from '../modules/asset-explorer/AssetExplorerModule'
import { ClothingModule } from '../modules/clothing/ClothingModule'
import { GunAnimatorModule } from '../modules/gun-animator/GunAnimatorModule'
import { WeaponsModule, type WeaponsTool } from '../modules/weapons/WeaponsModule'
import { WORKSPACE_MODULES, type AppRoute } from './moduleRegistry'

type Props = {
  onSessionLost: () => void
  onLogout: () => void
  onLicensesChanged: () => void
  refresh: number
}

const ACCOUNT: Array<['account' | 'licenses' | 'devices', string]> = [
  ['account', 'Conta'],
  ['licenses', 'Licenças'],
  ['devices', 'Dispositivos'],
]

export function AppShell({ onSessionLost, onLogout, onLicensesChanged, refresh }: Props) {
  const [route, setRoute] = useState<AppRoute>('overview')
  const weaponsTool: WeaponsTool = route === 'texture' || route === 'meta' ? route : 'weapons'
  const weaponsArea = route === 'weapons' || route === 'texture' || route === 'meta'
  const editorActive = route === 'weapons' || route === 'animator'

  const navItem = (id: AppRoute, label: string) => {
    const active = route === id || (id === 'weapons' && weaponsArea)
    return (
      <button
        key={id}
        type="button"
        onClick={() => setRoute(id)}
        aria-current={active ? 'page' : undefined}
        className={`relative flex items-center rounded-md px-3 py-2 text-left text-sm transition-colors ${active ? 'bg-wine/20 text-sand' : 'text-ink/60 hover:bg-sand/5 hover:text-sand'}`}
      >
        {active ? <span aria-hidden="true" className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded bg-sand" /> : null}
        {label}
      </button>
    )
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-56 shrink-0 flex-col gap-1 overflow-y-auto border-r border-sand/10 bg-[linear-gradient(180deg,rgb(128_0_32/0.16),rgb(0_0_0/0.9)_40%)] p-5">
          <div className="mb-8 flex items-center gap-2.5">
            <img src="/brand/vellum-logo.png" alt="" aria-hidden="true" className="h-6 w-auto drop-shadow-[0_0_10px_rgb(128_0_32/0.55)]" />
            <span className="text-[15px] font-black tracking-[0.28em] text-sand">VELLUM</span>
          </div>
          {navItem('overview', 'Início')}
          <p className="mb-1 mt-5 px-3 text-xs font-medium text-sand/45">Workspace</p>
          {WORKSPACE_MODULES.map((module) => navItem(module.id, module.label))}
          <p className="mb-1 mt-5 px-3 text-xs font-medium text-sand/45">Projetos</p>
          {navItem('vault', 'Cloud Vault')}
          <p className="mb-1 mt-5 px-3 text-xs font-medium text-sand/45">Sua conta</p>
          {ACCOUNT.map(([id, label]) => navItem(id, label))}
          <button
            type="button"
            onClick={onLogout}
            className="mt-auto rounded-md px-3 py-2 text-left text-sm text-ink/50 hover:bg-sand/5 hover:text-sand"
          >
            Sair
          </button>
        </aside>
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
              <main className="h-full overflow-y-auto p-10">
                <MetaInventory onAnimator={() => setRoute('animator')} />
              </main>
            ) : null}
            {route === 'overview' ? (
              <main className="relative h-full overflow-y-auto p-10">
                <div aria-hidden="true" className="pointer-events-none absolute right-0 top-0 h-72 w-[520px] rounded-full bg-wine/15 blur-[120px]" />
                <div className="relative">
                  <Overview key={refresh} onSessionLost={onSessionLost} onLicenses={() => setRoute('licenses')} onAnimator={() => setRoute('animator')} />
                </div>
              </main>
            ) : null}
            {route === 'clothing' ? <ClothingModule /> : null}
            {route === 'asset-explorer' ? <AssetExplorerModule /> : null}
            {route === 'vault' ? <main className="h-full overflow-y-auto p-10"><Studio tab="vault" /></main> : null}
            {route === 'account' ? <main className="h-full overflow-y-auto p-10"><Account onSessionLost={onSessionLost} /></main> : null}
            {route === 'licenses' ? (
              <main className="h-full overflow-y-auto p-10">
                <Licenses onSessionLost={onSessionLost} onChanged={onLicensesChanged} />
              </main>
            ) : null}
            {route === 'devices' ? <main className="h-full overflow-y-auto p-10"><Devices onSessionLost={onSessionLost} /></main> : null}
          </div>
        </div>
      </div>
    </div>
  )
}
