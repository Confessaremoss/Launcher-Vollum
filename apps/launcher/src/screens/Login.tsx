import { useEffect, useRef, useState } from 'react'
import { api, type ConnectStart } from '../api'
import { afterPoll, afterPollError, formatCountdown } from '../connect'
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
        if (afterPollError(e) === 'stop') {
          setPending(null)
          setMessage(errorMessage(e))
          return
        }
        // Rede ou servidor instável: mantém o código e tenta de novo com mais calma.
        setMessage('Conexão instável… tentando de novo.')
        timer = setTimeout(tick, 10_000)
        return
      }
      setMessage(null)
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
    <div className="relative grid h-full place-items-center overflow-hidden">
      <div aria-hidden="true" className="grain pointer-events-none absolute inset-0 [mask-image:radial-gradient(circle_at_center,black,transparent_65%)]" />
      <div aria-hidden="true" className="vl-glow pointer-events-none absolute left-1/2 top-1/3 h-80 w-[640px] -translate-x-1/2 rounded-full bg-wine/25 blur-[120px]" />
      <div className="relative flex w-[27rem] flex-col gap-6">
        <div className="flex flex-col items-center gap-3">
          <img src="/brand/vellum-logo.png" alt="" aria-hidden="true" className="h-16 w-auto drop-shadow-[0_0_24px_rgb(128_0_32/0.7)]" />
          <p className="text-lg font-black tracking-[0.32em] text-sand">VELLUM</p>
        </div>
        <Card className="flex flex-col gap-5 border-sand/12 bg-black/80 shadow-[0_40px_120px_-50px_rgb(128_0_32/0.9)] backdrop-blur">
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
              <p className="text-sm text-silver/70">
                {pending.opened ? 'Abrimos o site do VELLUM no seu navegador.' : 'Não conseguimos abrir o navegador. Abra este endereço:'} Confira se o código lá é este:
              </p>
              {!pending.opened && <p className="break-all text-xs text-champagne/80 select-all">{pending.verificationUri}</p>}
              <p className="text-center font-mono text-4xl font-bold tracking-[0.35em] text-sand" data-testid="user-code">{pending.userCode}</p>
              <p className="text-center text-xs text-silver/50">Vence em {formatCountdown(left)} · aguardando aprovação…</p>
              <p className="text-xs text-silver/50">Depois de aprovar, o navegador volta para este Launcher e ele entra sozinho.</p>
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
