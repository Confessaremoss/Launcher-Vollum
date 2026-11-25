import { useCallback, useEffect, useState } from 'react'
import { api, type BuildInfo } from './api'
import { Account } from './screens/Account'
import { Devices } from './screens/Devices'
import { Licenses } from './screens/Licenses'
import { Login } from './screens/Login'
import { Overview } from './screens/Overview'
import { GunAnimator } from './animator/GunAnimator'
import { Splash } from './Splash'
import { MetaInventory } from './screens/MetaInventory'
import { TextureLab } from './screens/TextureLab'
import { Studio, type StudioTab } from './screens/Studio'

type Stage = 'loading' | 'login' | 'app'
type Tab = 'overview' | StudioTab | 'account' | 'licenses' | 'devices'

const GROUPS: Array<{ title: string | null; items: Array<[Tab, string]> }> = [
  { title: null, items: [['overview', 'Início']] },
  { title: 'Armas', items: [['animator', 'Gun Animator'], ['meta', 'Meta & Inventory']] },
  { title: 'Texturas', items: [['texture', 'Texture & Shader Lab']] },
  { title: 'Projetos', items: [['vault', 'Cloud Vault']] },
]
const SOON = ['Roupas', 'Tatuagens']
const ACCOUNT: Array<[Tab, string]> = [
  ['account', 'Conta'],
  ['licenses', 'Licenças'],
  ['devices', 'Dispositivos'],
]

export function App() {
  const [stage, setStage] = useState<Stage>('loading')
  const [tab, setTab] = useState<Tab>('overview')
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

  // Qualquer tela que receber "sessão inválida" volta para o login.
  const onSessionLost = useCallback(() => setStage('login'), [])
  const onLoggedIn = useCallback(() => setStage('app'), [])

  const banner = build?.testMode ? (
    <div className="bg-wine px-4 py-1 text-center font-mono text-[11px] uppercase tracking-[0.2em] text-sand">
      MODO DE TESTE · servidores locais ({build.siteUrl})
    </div>
  ) : null

  const overlay = splash ? <Splash onDone={endSplash} /> : null
  if (stage === 'loading') return <div className="h-full bg-black">{overlay}</div>
  if (stage === 'login') {
    return (
      <div className="flex h-full flex-col">
        {overlay}
        {banner}
        <div className="flex-1">
          <Login onDone={onLoggedIn} />
        </div>
      </div>
    )
  }

  const item = ([id, label]: [Tab, string]) => (
    <button
      key={id}
      onClick={() => setTab(id)}
      aria-current={tab === id ? 'page' : undefined}
      className={`relative flex items-center rounded-md px-3 py-2 text-left text-sm transition-colors ${tab === id ? 'bg-wine/20 text-sand' : 'text-ink/60 hover:bg-sand/5 hover:text-sand'}`}
    >
      {tab === id ? <span aria-hidden="true" className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded bg-sand" /> : null}
      {label}
    </button>
  )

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
          {GROUPS.map((g) => (
            <div key={g.title ?? 'top'} className="flex flex-col gap-0.5">
              {g.title ? <p className="mb-1 mt-5 px-3 text-xs font-medium text-sand/45">{g.title}</p> : null}
              {g.items.map(item)}
            </div>
          ))}
          <p className="mb-1 mt-5 px-3 text-xs font-medium text-sand/45">Em breve</p>
          {SOON.map((x) => (
            <span key={x} className="flex items-center justify-between rounded-md px-3 py-1.5 text-sm text-ink/30">{x}<span className="text-[10px]">em breve</span></span>
          ))}
          <p className="mb-1 mt-5 px-3 text-xs font-medium text-sand/45">Sua conta</p>
          {ACCOUNT.map(item)}
          <button
            onClick={async () => {
              await api.logout()
              setStage('login')
            }}
            className="mt-auto pt-4 rounded-md px-3 py-2 text-left text-sm text-ink/50 hover:bg-sand/5 hover:text-sand"
          >
            Sair
          </button>
        </aside>
        <div className="relative min-w-0 flex-1">
          {/* O Gun Animator fica montado para não perder o projeto aberto ao trocar de aba. */}
          <div className={tab === 'animator' ? 'absolute inset-0' : 'hidden'}>
            <GunAnimator active={tab === 'animator'} />
          </div>
          <div className={tab === 'texture' ? 'absolute inset-0' : 'hidden'}>
            <TextureLab active={tab === 'texture'} onAnimator={() => setTab('animator')} />
          </div>
          {tab !== 'animator' && tab !== 'texture' ? (
            <main className="relative h-full overflow-y-auto p-10">
              <div aria-hidden="true" className="pointer-events-none absolute right-0 top-0 h-72 w-[520px] rounded-full bg-wine/15 blur-[120px]" />
              <div className="relative">
                {tab === 'overview' && <Overview key={refresh} onSessionLost={onSessionLost} onLicenses={() => setTab('licenses')} onAnimator={() => setTab('animator')} />}
                {tab === 'meta' && <MetaInventory onAnimator={() => setTab('animator')} />}
                {tab === 'vault' && <Studio tab={tab} />}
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
