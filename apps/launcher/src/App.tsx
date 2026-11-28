import { useCallback, useEffect, useState } from 'react'
import { api, type BuildInfo } from './api'
import { AppShell } from './app/AppShell'
import { GtaSetup } from './screens/GtaSetup'
import { getGtaPath, gtaSetupSkipped } from './app/environment'
import { Login } from './screens/Login'
import { Splash } from './Splash'

type Stage = 'loading' | 'login' | 'app'

export function App() {
  const [stage, setStage] = useState<Stage>('loading')
  const [needsSetup, setNeedsSetup] = useState(() => !getGtaPath() && !gtaSetupSkipped())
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
    <div className="bg-wine px-3 py-0.5 text-center font-mono text-[10.5px] uppercase tracking-[0.14em] text-sand">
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

  if (needsSetup) {
    return (
      <div className="flex h-full flex-col">
        {overlay}
        {banner}
        <div className="min-h-0 flex-1"><GtaSetup onDone={() => setNeedsSetup(false)} /></div>
      </div>
    )
  }

  return (
    <div className="flex h-full flex-col">
      {overlay}
      {banner}
      <div className="min-h-0 flex-1">
        <AppShell
          onSessionLost={onSessionLost}
          onLogout={async () => {
            await api.logout()
            setStage('login')
          }}
          onLicensesChanged={() => setRefresh((n) => n + 1)}
          refresh={refresh}
        />
      </div>
    </div>
  )
}
