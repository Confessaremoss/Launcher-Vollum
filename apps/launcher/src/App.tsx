import { useCallback, useEffect, useState } from 'react'
import { Account } from './screens/Account'
import { Devices } from './screens/Devices'
import { Login } from './screens/Login'
import { Mfa } from './screens/Mfa'
import { Overview } from './screens/Overview'
import { api } from './api'

type Stage = 'loading' | 'login' | 'mfa' | 'app'
type Tab = 'overview' | 'account' | 'devices'

const TABS: Array<[Tab, string]> = [
  ['overview', 'Visão geral'],
  ['account', 'Conta e segurança'],
  ['devices', 'Dispositivos'],
]

export function App() {
  const [stage, setStage] = useState<Stage>('loading')
  const [tab, setTab] = useState<Tab>('overview')

  useEffect(() => {
    api.sessionRestore().then((ok) => setStage(ok ? 'app' : 'login'), () => setStage('login'))
  }, [])

  // Qualquer tela que receber "sessão inválida" volta para o login.
  const onSessionLost = useCallback(() => setStage('login'), [])

  if (stage === 'loading') {
    return <div className="grid h-full place-items-center text-xs tracking-[0.6em] text-champagne/60">VELLUM</div>
  }
  if (stage === 'login') return <Login onDone={(r) => setStage(r === 'mfa_required' ? 'mfa' : 'app')} />
  if (stage === 'mfa') return <Mfa onDone={() => setStage('app')} onBack={() => setStage('login')} />

  return (
    <div className="flex h-full">
      <aside className="flex w-60 flex-col gap-1 border-r border-champagne/10 p-6">
        <p className="mb-8 text-sm tracking-[0.5em] text-champagne">VELLUM</p>
        {TABS.map(([id, label]) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`rounded-lg px-3 py-2 text-left text-sm transition ${tab === id ? 'bg-champagne/10 text-champagne' : 'text-silver/70 hover:text-champagne'}`}
          >
            {label}
          </button>
        ))}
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
        {tab === 'account' && <Account onSessionLost={onSessionLost} />}
        {tab === 'devices' && <Devices onSessionLost={onSessionLost} />}
      </main>
    </div>
  )
}
