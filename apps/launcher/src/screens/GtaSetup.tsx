// Primeira tela depois do login: escolher a pasta do GTA V para o catálogo de roupas do Explorer.
import { useState } from 'react'
import { api } from '../api'
import { errorMessage } from '../messages'
import { setGtaPath, skipGtaSetup } from '../app/environment'
import { StudioBackdrop, VellumLogo, Wordmark } from '../ui'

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
      setError('Essa pasta não tem o GTA5.exe e o x64v.rpf. Escolha a pasta raiz do jogo.')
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
    <div className="relative grid h-full place-items-center overflow-hidden bg-black px-4">
      <StudioBackdrop />
      <div className="relative flex w-full max-w-[34rem] flex-col">
        <div className="flex items-center gap-5">
          <VellumLogo className="h-14 w-auto" />
          <Wordmark size="lg" sub="Configuração inicial" />
        </div>
        <div className="mt-10 border-t border-sand/10 pt-6">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-sand/45">01 · Pasta do GTA V</p>
          <p className="mt-3 text-sm leading-relaxed text-sand/75">
            O VELLUM Explorer lê as roupas originais do seu GTA V (masculino e feminino) direto da sua instalação, para você pesquisar, ver em 3D e usar no Cloth Studio.
            Nada do jogo é enviado para fora do seu PC.
          </p>
          <div className="mt-5 flex items-center gap-3 border border-sand/15 bg-[#070707] px-3 py-2.5">
            <span className={`min-w-0 flex-1 truncate font-mono text-xs ${path ? 'text-sand' : 'text-sand/35'}`}>{path || 'C:\\Program Files\\Rockstar Games\\Grand Theft Auto V'}</span>
            <button type="button" onClick={() => void choose()} disabled={state === 'checking' || state === 'keys'}
              className="h-8 shrink-0 border border-wine bg-wine px-4 text-xs font-medium text-sand hover:bg-[#99002a] disabled:opacity-40">
              {state === 'checking' ? 'Conferindo…' : state === 'keys' ? 'Lendo o GTA5.exe…' : 'Selecionar pasta'}
            </button>
          </div>
          {error ? <p role="alert" className="mt-2 text-xs text-champagne">{error}</p> : null}
        </div>
        <div className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-sand/10 pt-4 text-xs">
          <span className="text-sand/35">Dá para mudar depois na barra de status do Início.</span>
          <button type="button" onClick={() => { skipGtaSetup(); onDone() }} className="text-sand/45 underline-offset-4 hover:text-sand hover:underline">Configurar depois</button>
        </div>
      </div>
    </div>
  )
}
