'use client'

import Script from 'next/script'
import { useCallback, useEffect, useRef } from 'react'

type TurnstileApi = {
  render: (el: HTMLElement, opts: { sitekey: string; theme: 'dark' }) => string
  reset: (id: string) => void
  remove: (id: string) => void
}
declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

/**
 * Cloudflare Turnstile com renderização explícita: funciona na navegação pelo cliente e é resetado
 * a cada resposta da action (o token vale uma vez só). Só aparece com site key (staging/produção).
 * O widget grava o token no campo `cf-turnstile-response` do form.
 */
export function Turnstile({ siteKey, nonce, resetKey }: { siteKey?: string; nonce?: string; resetKey?: unknown }) {
  const box = useRef<HTMLDivElement>(null)
  const widget = useRef<string | null>(null)

  const mount = useCallback(() => {
    if (!siteKey || !box.current || !window.turnstile || widget.current) return
    widget.current = window.turnstile.render(box.current, { sitekey: siteKey, theme: 'dark' })
  }, [siteKey])

  useEffect(() => {
    mount()
    return () => {
      if (widget.current && window.turnstile) window.turnstile.remove(widget.current)
      widget.current = null
    }
  }, [mount])

  useEffect(() => {
    if (widget.current && window.turnstile) window.turnstile.reset(widget.current)
  }, [resetKey])

  if (!siteKey) return null
  return (
    <>
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" nonce={nonce} onReady={mount} />
      <div ref={box} />
    </>
  )
}
