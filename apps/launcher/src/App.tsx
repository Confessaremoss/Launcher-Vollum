import { useCallback, useEffect, useRef, useState } from 'react'
import api, { type BuildInfo } from './api'
import { Account } from './screens/Account'
import { Devices } from './screens/Devices'
import { Licenses } from './screens/Licenses'
import { Login } from './screens/Login'
import { Overview } from './screens/Overview'
import { GunAnimator } from './animator/GunAnimator'
import { Studio } from './screens/Studio'
import { TextureLab } from './screens/TextureLab'
import { MetaInventory } from './screens/MetaInventory'
import { CloudVault } from './screens/CloudVault'
import { Settings } from './screens/Settings'
import './styles.css'

type Stage = 'splash' | 'loading' | 'login' | 'app'
type Tab = 'overview' | 'animator' | 'texture' | 'meta' | 'vault' | 'account' | 'licenses' | 'devices' | 'settings'

const MAIN_TABS: Array<[Tab, string]> = [
  ['overview', 'Dashboard'],
  ['animator', 'Gun Animator'],
  ['texture', 'Texture & Shader Lab'],
  ['meta', 'Meta & Inventory'],
  ['vault', 'Cloud Vault'],
]

const ACCOUNT_TABS: Array<[Tab, string]> = [
  ['account', 'Conta'],
  ['licenses', 'Licenças'],
  ['devices', 'Dispositivos'],
  ['settings', 'Configurações'],
]

const TAB_ICONS: Record<Tab, string> = {
  overview: '▣',
  animator: '⚙',
  texture: '◆',
  meta: '◈',
  vault: '◇',
  account: '⬤',
  licenses: '◆',
  devices: '▣',
  settings: '⚙',
}

export function App() {
  const [stage, setStage] = useState<Stage>('splash')
  const [tab, setTab] = useState<Tab>('overview')
  const [build, setBuild] = useState<BuildInfo | null>(null)
  const [refresh, setRefresh] = useState(0)
  const splashRef = useRef<HTMLDivElement>(null)

  // Splash screen animation
  useEffect(() => {
    const timer = setTimeout(() => {
      setStage('loading')
      api.buildInfo().then(setBuild, () => setBuild(null))
      api.sessionRestore().then((ok) => setStage(ok ? 'app' : 'login'))
    }, 2200)
    return () => clearTimeout(timer)
  }, [])

  const onLoggedIn = useCallback(() => {
    setStage('app')
    setRefresh((r) => r + 1)
  }, [])

  const onSessionLost = useCallback(() => {
    setStage('login')
  }, [])

  const handleTabClick = useCallback((t: Tab) => {
    if (MAIN_TABS.some(([k]) => k === t) || ACCOUNT_TABS.some(([k]) => k === t)) {
      setTab(t)
    }
  }, [])

  if (stage === 'splash') {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-black" role="img" aria-label="VELLUM carregando">
        <div className="flex flex-col items-center gap-4 text-center vl-animate-logo-reveal">
          <div className="relative w-28 h-28">
            <img
              src="/brand/vellum-logo.png"
              alt=""
              aria-hidden="true"
              className="w-full h-full object-contain drop-shadow-[0_0_24px_rgba(128,0,32,0.5)]"
            />
            <div className="absolute inset-0 rounded-full border-2 border-wine/30 vl-animate-glow-pulse" />
          </div>
          <p className="vl-stagger-2 font-black text-[18px] uppercase tracking-[0.35em] text-sand">VELLUM</p>
          <p className="vl-stagger-3 font-mono text-[11px] text-ink/40 tracking-[0.15em]">Estúdio de armas para FiveM</p>
          <div className="vl-stagger-4 w-48 h-px bg-gradient-to-r from-transparent via-wine/40 to-transparent rounded-full" />
        </div>
      </div>
    )
  }

  if (stage === 'loading') {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-black">
        <div className="flex flex-col items-center gap-4 vl-animate-fade-in">
          <div className="relative w-20 h-20">
            <img src="/brand/vellum-logo.png" alt="" aria-hidden="true" className="w-full h-full object-contain" />
            <div className="absolute inset-0 rounded-full border-2 border-wine/30 vl-animate-glow-pulse" />
          </div>
          <p className="font-mono text-[12px] text-ink/50">Iniciando VELLUM Launcher...</p>
        </div>
      </div>
    )
  }

  if (stage === 'login') {
    return <Login onDone={onLoggedIn} build={build} key={refresh} />
  }

  return (
    <div className="h-screen w-screen flex overflow-hidden bg-black grain grain-subtle">
      <aside className="flex h-full w-64 shrink-0 flex-col border-r border-sand/10 bg-black/95 backdrop-blur-xl">
        <div className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-sand/10 px-4">
          <div className="flex items-center gap-2">
            <img src="/brand/vellum-logo.png" alt="" aria-hidden="true" className="h-7 w-auto drop-shadow-[0_0_8px_rgba(128,0,32,0.5)]" />
            <span className="font-black text-[14px] uppercase tracking-[0.3em] text-sand">VELLUM</span>
          </div>
          {build && <span className="font-mono text-[10px] text-ink/35">v{build.version}</span>}
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-1" role="navigation" aria-label="Navegação principal">
          <div className="mb-4">
            <p className="mb-2 px-3 font-mono text-[10px] uppercase tracking-[0.2em] text-sand/40">Ferramentas</p>
            {MAIN_TABS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => handleTabClick(key)}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 font-medium text-sm transition-all duration-200 ${
                  tab === key
                    ? 'bg-wine/15 text-sand border-l-2 border-wine'
                    : 'text-ink/60 hover:bg-sand/5 hover:text-sand'
                }`}
              >
                <span className="w-5 text-center text-[14px]">{TAB_ICONS[key]}</span>
                {label}
              </button>
            ))}
          </div>

          <div className="pt-4 border-t border-sand/10">
            <p className="mb-2 px-3 font-mono text-[10px] uppercase tracking-[0.2em] text-sand/40">Conta</p>
            {ACCOUNT_TABS.map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => handleTabClick(key)}
                className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 font-medium text-sm transition-all duration-200 ${
                  tab === key
                    ? 'bg-wine/15 text-sand border-l-2 border-wine'
                    : 'text-ink/60 hover:bg-sand/5 hover:text-sand'
                }`}
              >
                <span className="w-5 text-center text-[14px]">{TAB_ICONS[key]}</span>
                {label}
              </button>
            ))}
          </div>
        </nav>

        <div className="shrink-0 border-t border-sand/10 p-3">
          <button
            onClick={async () => { await api.logout(); setStage('login'); }}
            className="w-full flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-ink/50 hover:bg-sand/5 hover:text-sand transition-colors"
          >
            <span className="w-5 text-center">⎋</span> Sair
          </button>
        </div>
      </aside>

      <main className="flex-1 overflow-hidden relative">
        {tab === 'overview' && <Overview key={refresh} />}
        {tab === 'animator' && <GunAnimator />}
        {tab === 'texture' && <TextureLab />}
        {tab === 'meta' && <MetaInventory />}
        {tab === 'vault' && <CloudVault />}
        {tab === 'account' && <Account onSessionLost={onSessionLost} />}
        {tab === 'licenses' && <Licenses />}
        {tab === 'devices' && <Devices onSessionLost={onSessionLost} />}
        {tab === 'settings' && <Settings />}
      </main>
    </div>
  )
}