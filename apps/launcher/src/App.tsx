import { useCallback, useEffect, useState } from 'react'
import { api, type BuildInfo } from './api'
import { Account } from './screens/Account'
import { Devices } from './screens/Devices'
import { Login } from './screens/Login'
import { Overview } from './screens/Overview'
import { Studio, type StudioTab } from './screens/Studio'

type Stage = 'loading' | 'login' | 'app'
type Tab = 'overview' | StudioTab | 'account' | 'devices'

const MAIN: Array<[Tab, string]> = [
  ['overview', 'Dashboard'],
  ['animator', 'Gun Animator'],
  ['texture', 'Texture & Shader Lab'],
  ['meta', 'Meta & Inventory'],
  ['vault', 'Cloud Vault'],
]
const ACCOUNT: Array<[Tab, string]> = [
  ['account', 'Conta'],
  ['devices', 'Dispositivos'],
]

export function App() {
  const [stage, setStage] = useState<Stage>('loading')
  const [tab, setTab] = useState<Tab>('overview')
  const [build, setBuild] = useState<BuildInfo | null>(null)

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
    <div className="bg-champagne px-4 py-1 text-center text-xs font-medium tracking-widest text-black">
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
      className={`rounded-lg px-3 py-2 text-left text-sm transition ${tab === id ? 'bg-champagne/10 text-champagne' : 'text-silver/70 hover:text-champagne'}`}
    >
      {label}
    </button>
  )

  return (
    <div className="flex h-full flex-col">
      {banner}
      <div className="flex min-h-0 flex-1">
      <aside className="flex w-60 flex-col gap-1 border-r border-champagne/10 p-6">
        <p className="mb-8 text-sm tracking-[0.5em] text-champagne">VELLUM</p>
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
        {tab === 'overview' && <Overview onSessionLost={onSessionLost} />}
        {(tab === 'animator' || tab === 'texture' || tab === 'meta' || tab === 'vault') && <Studio tab={tab} />}
        {tab === 'account' && <Account onSessionLost={onSessionLost} />}
        {tab === 'devices' && <Devices onSessionLost={onSessionLost} />}
      </main>
      </div>
    </div>
  )
}
