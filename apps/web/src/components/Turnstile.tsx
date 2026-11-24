import Script from 'next/script'

/** Widget do Cloudflare Turnstile. Só aparece se houver site key (produção/staging). Grava `cf-turnstile-response` no form. */
export function Turnstile({ siteKey, nonce }: { siteKey?: string; nonce?: string }) {
  if (!siteKey) return null
  return (
    <>
      <Script src="https://challenges.cloudflare.com/turnstile/v0/api.js" strategy="afterInteractive" nonce={nonce} />
      <div className="cf-turnstile" data-sitekey={siteKey} data-theme="dark" />
    </>
  )
}
