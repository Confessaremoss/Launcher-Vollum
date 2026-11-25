import { useCallback, useEffect, useState } from 'react'
import { api, type BuildInfo } from './api'
import { Account } from './screens/Account'
import { Devices } from './screens/Devices'
import { Licenses } from './screens/Licenses'
import { Login } from './screens/Login'
import { Overview } from './screens/Overview'
import { Studio, type StudioTab } from './screens/Studio'

type Stage = 'loading' | 'login' | 'app'
type Tab = 'overview' | StudioTab | 'account' | 'licenses' | 'devices'

const MAIN: Array<[Tab, string]> = [
  ['overview', 'Dashboard'],
  ['animator', 'Gun Animator'],
  ['texture', 'Texture & Shader Lab'],
  ['meta', 'Meta & Inventory'],
  ['vault', 'Cloud Vault'],
]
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
    <div className="bg-wine px-4 py-1 text-center text-xs font-medium tracking-widest text-champagne">
      MODO DE TESTE · servidores locais ({build.siteUrl})
    </div>
  ) : null

  if (stage === 'loading') {
    return <div className="grid h-full place-items-center text-xs tracking-[0.6em] text-champagne/60">VELLUM</div>
  }
  if (stage === 'login') {
    return (
      <div className="flex h-full flex-col">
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
      className={`rounded-lg px-3 py-2 text-left text-sm transition ${tab === id ? 'bg-wine/30 text-champagne shadow-[inset_2px_0_0] shadow-wine' : 'text-silver/70 hover:bg-wine/10 hover:text-champagne'}`}
    >
      {label}
    </button>
  )

  return (
    <div className="flex h-full flex-col">
      {banner}
      <div className="flex min-h-0 flex-1">
      <aside className="flex w-60 flex-col gap-1 border-r border-champagne/10 bg-[linear-gradient(180deg,rgb(128_0_32/0.12),transparent_40%)] p-6">
        <p className="mb-8 flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-lg border border-wine/70 bg-wine/25 text-sm font-bold text-champagne">V</span>
          <span className="text-sm font-semibold tracking-[0.45em] text-champagne">VELLUM</span>
        </p>
        {MAIN.map(item)}
        <p className="mt-6 mb-1 px-3 text-xs tracking-[0.3em] text-silver/40">CONTA</p>
        {ACCOUNT.map(item)}
        <button
          onClick={async () => {
            await api.logout()
            setStage('login')
          }}
          className="mt-auto rounded-lg px-3 py-2 text-left text-sm text-silver/50 hover:text-champagne"
        >
          Sair
        </button>
      </aside>
      <main className="flex-1 overflow-y-auto p-10">
        {tab === 'overview' && <Overview key={refresh} onSessionLost={onSessionLost} onLicenses={() => setTab('licenses')} />}
        {(tab === 'animator' || tab === 'texture' || tab === 'meta' || tab === 'vault') && <Studio tab={tab} />}
        {tab === 'account' && <Account onSessionLost={onSessionLost} />}
        {tab === 'licenses' && <Licenses onSessionLost={onSessionLost} onChanged={() => setRefresh((n) => n + 1)} />}
        {tab === 'devices' && <Devices onSessionLost={onSessionLost} />}
      </main>
      </div>
    </div>
  )
}
