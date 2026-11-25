import { useEffect, useRef, useState } from 'react'
import { api, type ConnectStart } from '../api'
import { afterPoll, formatCountdown } from '../connect'
import { errorMessage } from '../messages'
import { Button, Card, ErrorText } from '../ui'

/**
 * Login pelo navegador: o Launcher pede um código, abre o site, a pessoa aprova (com MFA lá) e o Launcher entra.
 * A senha nunca passa pelo Launcher.
 */
export function Login({ onDone }: { onDone: () => void }) {
  const [pending, setPending] = useState<ConnectStart | null>(null)
  const [left, setLeft] = useState(0)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  async function start(note: string | null = null) {
    setBusy(true)
    setMessage(note)
    try {
      const p = await api.connectStart()
      if (!alive.current) return
      setPending(p)
      setLeft(p.expiresIn)
    } catch (e) {
      setMessage(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  // Consulta o servidor a cada "interval" segundos enquanto há código pendente.
  useEffect(() => {
    if (!pending) return
    let stopped = false
    const tick = async () => {
      if (stopped) return
      try {
        const step = afterPoll(await api.connectPoll())
        if (stopped || !alive.current) return
        if (step.kind === 'done') return onDone()
        if (step.kind === 'stop') {
          setPending(null)
          setMessage(step.message)
          return
        }
        if (step.kind === 'restart') {
          setPending(null)
          return void start(step.message)
        }
      } catch (e) {
        if (stopped) return
        setPending(null)
        setMessage(errorMessage(e))
        return
      }
      timer = setTimeout(tick, Math.max(2, pending.interval) * 1000)
    }
    let timer = setTimeout(tick, Math.max(2, pending.interval) * 1000)
    const clock = setInterval(() => setLeft((s) => s - 1), 1000)
    return () => {
      stopped = true
      clearTimeout(timer)
      clearInterval(clock)
    }
  }, [pending, onDone])

  async function cancel() {
    await api.connectCancel().catch(() => undefined)
    setPending(null)
  }

  return (
    <div className="grid h-full place-items-center">
      <div className="flex w-[26rem] flex-col gap-6">
        <p className="text-center text-sm tracking-[0.6em] text-champagne">VELLUM</p>
        <Card className="flex flex-col gap-5">
          {!pending ? (
            <>
              <p className="text-sm text-silver/70">
                Entre com a sua conta VELLUM pelo navegador. Lá você confirma este computador (e a verificação em duas etapas, se estiver ativa).
              </p>
              <ErrorText>{message}</ErrorText>
              <Button onClick={() => void start()} disabled={busy}>{busy ? 'Gerando código…' : 'Entrar com o navegador'}</Button>
            </>
          ) : (
            <>
              <p className="text-sm text-silver/70">Abrimos o site do VELLUM no seu navegador. Confira se o código lá é este:</p>
              <p className="text-center text-4xl tracking-[0.35em] text-champagne" data-testid="user-code">{pending.userCode}</p>
              <p className="text-center text-xs text-silver/50">Vence em {formatCountdown(left)} · aguardando aprovação…</p>
              {message && <p className="text-sm text-silver/70">{message}</p>}
              <div className="flex gap-3">
                <Button variant="ghost" onClick={() => void api.connectReopen().catch((e) => setMessage(errorMessage(e)))}>Abrir o navegador de novo</Button>
                <Button variant="ghost" onClick={() => void cancel()}>Cancelar</Button>
              </div>
            </>
          )}
        </Card>
        <button className="text-center text-xs text-silver/50 hover:text-champagne" onClick={() => void api.openSite('/cadastro')}>
          Ainda não tem conta? Crie no site do VELLUM.
        </button>
      </div>
    </div>
  )
}
