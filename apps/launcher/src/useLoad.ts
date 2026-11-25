import { useCallback, useEffect, useState } from 'react'
import { errorMessage, isLauncherError } from './messages'

/** Carrega dados do núcleo; se a sessão acabou, avisa o App para voltar ao login. */
export function useLoad<T>(load: () => Promise<T>, onSessionLost: () => void) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const reload = useCallback(async () => {
    try {
      setData(await load())
      setError(null)
    } catch (e) {
      if (isLauncherError(e) && (e.code === 'sessao_invalida' || e.code === 'sem_sessao' || e.code === 'conta_banida')) return onSessionLost()
      setError(errorMessage(e))
    }
  }, [load, onSessionLost])
  useEffect(() => {
    void reload()
  }, [reload])
  return { data, error, reload }
}
