import { useCallback, useEffect, useState } from 'react'
import { api, type BuildInfo } from './api'
import { AppShell } from './app/AppShell'
import { GtaSetup } from './screens/GtaSetup'
import { getGtaPath, gtaSetupSkipped } from './app/environment'
import { Login } from './screens/Login'
import { Splash } from './Splash'
import { tr } from './i18n'

type Stage = 'loading' | 'login' | 'app'

/** Tem licença ativa neste PC? (sessão antiga, de antes da ativação por key, pode não ter). */
async function hasKeyHere(): Promise<boolean> {
  const list = await api.licenses()
  return list.some((l) => l.status === 'available' && l.where === 'this' && !l.expired)
}

export function App() {
  const [stage, setStage] = useState<Stage>('loading')
  const [needsSetup, setNeedsSetup] = useState(() => !getGtaPath() && !gtaSetupSkipped())
  const [build, setBuild] = useState<BuildInfo | null>(null)
  const [refresh, setRefresh] = useState(0)
  const [splash, setSplash] = useState(true)
  /** Sessão válida mas sem key ativa neste PC: pede a key (e-mail já preenchido). */
  const [activateEmail, setActivateEmail] = useState('')
  const endSplash = useCallback(() => setSplash(false), [])

  useEffect(() => {
    api.buildInfo().then(setBuild, () => undefined)
  }, [])

  // Fail-closed: sem sessão, sem key ativa neste PC ou erro ao conferir = tela de ativação.
  const gate = useCallback(async () => {
    try {
      if (!(await api.sessionRestore())) { setActivateEmail(''); return setStage('login') }
      if (await hasKeyHere()) return setStage('app')
      setActivateEmail(await api.me().then((m) => m.email, () => ''))
      setStage('login')
    } catch {
      setStage('login')
    }
  }, [])
  useEffect(() => { void gate() }, [gate])

  // Qualquer tela que receber "sessão inválida" volta para a ativação.
  const onSessionLost = useCallback(() => { setActivateEmail(''); setStage('login') }, [])
  const onLoggedIn = useCallback(() => { setActivateEmail(''); setStage('app') }, [])

  const banner = build?.testMode ? (
    <div className="bg-wine px-3 py-0.5 text-center font-mono text-[10px] uppercase tracking-[0.14em] text-sand">
      {tr('MODO DE TESTE · servidores locais (')}{build.siteUrl})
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
          <Login key={activateEmail} email={activateEmail} onDone={onLoggedIn} />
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
