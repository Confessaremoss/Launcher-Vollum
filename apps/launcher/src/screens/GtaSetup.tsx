// Primeira tela depois do login: escolher a pasta do GTA V para o catálogo de roupas do Explorer.
import { useState } from 'react'
import { api } from '../api'
import { errorMessage } from '../messages'
import { setGtaPath, skipGtaSetup } from '../app/environment'
import { StudioBackdrop, VellumLogo, Wordmark } from '../ui'
import { tr } from '../i18n'

export function GtaSetup({ onDone }: { onDone: () => void }) {
  const [path, setPath] = useState('')
  const [state, setState] = useState<'idle' | 'checking' | 'keys' | 'error'>('idle')
  const [error, setError] = useState<string | null>(null)

  const choose = async () => {
    setError(null)
    const picked = await api.explorer.pickFolder('Pasta do GTA V (onde fica o GTA5.exe)').catch(() => null)
    if (!picked) return
    setPath(picked)
    setState('checking')
    if (!(await api.explorer.gtaCheck(picked).catch(() => false))) {
      setState('error')
      setError(tr('Essa pasta não tem o GTA5.exe e o x64v.rpf. Escolha a pasta raiz do jogo.'))
      return
    }
    setState('keys')
    try {
      await api.explorer.loadKeys(picked)
      setGtaPath(picked)
      onDone()
    } catch (e) {
      setState('error')
      setError(errorMessage(e))
    }
  }

  return (
    <div className="relative bg-black grid h-full place-items-center overflow-hidden px-4">
      <StudioBackdrop />
      <div className="relative flex w-[min(440px,92%)] flex-col border border-sand/10 bg-ink-900 p-6">
        <div className="flex flex-col items-center gap-4">
          <VellumLogo className="h-14 w-auto" />
          <Wordmark size="lg" sub={tr('Configuração inicial')} />
        </div>
        <div className="mt-6 border-t border-sand/10 pt-5">
          <h1 className="text-sm font-semibold text-sand">{tr('Onde está o GTA V?')}</h1>
          <p className="mt-2 text-xs leading-relaxed text-sand/75">
            {tr('O VELLUM Explorer lê as roupas originais do seu GTA V (masculino e feminino) direto da sua instalação, para você pesquisar, ver em 3D e usar no Cloth Studio. Nada do jogo é enviado para fora do seu PC.')}</p>
          <div className="mt-4 flex items-center gap-3 border border-sand/20 bg-ink-800 px-2 py-1.5">
            <span className={`min-w-0 flex-1 truncate font-mono text-xs ${path ? 'text-sand' : 'text-sand/35'}`}>{path || 'Nenhuma pasta selecionada'}</span>
            <button type="button" onClick={() => void choose()} disabled={state === 'checking' || state === 'keys'}
              className="h-9 shrink-0 vl-cut-sm border border-sand bg-sand px-4 text-xs font-medium text-ink hover:bg-sand/85 disabled:opacity-40">
              {state === 'checking' ? tr('Conferindo…') : state === 'keys' ? 'Lendo o GTA5.exe…' : 'Selecionar pasta'}
            </button>
          </div>
          {error ? <p role="alert" className="mt-2 border border-wine-hover px-2 py-1 text-xs text-sand shadow-[inset_2px_0_0_#FFFFFF]">{error}</p> : null}
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-sand/10 pt-4 text-xs">
          <span className="text-sand/35">{tr('Dá para mudar depois na barra de status do Início.')}</span>
          <button type="button" onClick={() => { skipGtaSetup(); onDone() }} className="text-sand/55 underline-offset-4 hover:text-sand hover:underline">{tr('Configurar depois')}</button>
        </div>
      </div>
    </div>
  )
}
