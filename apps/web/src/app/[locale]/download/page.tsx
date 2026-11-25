import { Badge, Eyebrow, btn } from '@/components/vellum'
import { PublicFrame } from '@/components/site/PublicFrame'
import { env } from '@/lib/security/server-env'
import { cn } from '@/lib/utils'

const reqs = [
  { k: 'Sistema', v: 'Windows 10 ou 11, 64 bits' },
  { k: 'Segurança', v: 'TPM 2.0 recomendado' },
  { k: 'Conexão', v: 'Internet para entrar e validar a licença' },
]

export default function Download() {
  const url = env.NEXT_PUBLIC_DOWNLOAD_URL
  return (
    <PublicFrame>
      <section className="relative overflow-hidden px-5 pb-28 pt-36 md:px-8 md:pt-44">
        <div aria-hidden="true" className="vl-glow pointer-events-none absolute left-1/2 top-24 h-80 w-[760px] -translate-x-1/2 rounded-full bg-wine/25 blur-[130px]" />
        <div className="relative mx-auto max-w-5xl">
          <Eyebrow>Download</Eyebrow>
          <h1 className="mt-6 text-balance text-5xl font-black tracking-[-0.03em] text-sand md:text-6xl">Instale o launcher.</h1>
          <div className="mt-12 grid overflow-hidden rounded-2xl border border-wine/50 shadow-[0_40px_120px_-50px_rgb(128_0_32/0.9)] md:grid-cols-[1.3fr_1fr]">
            <div className="flex flex-col gap-8 bg-[linear-gradient(160deg,rgb(128_0_32/0.25),transparent_60%)] p-8 md:p-12">
              <div className="flex items-center gap-4">
                <img src="/brand/vellum-logo.png" alt="" aria-hidden="true" className="h-12 w-auto drop-shadow-[0_0_18px_rgb(128_0_32/0.7)]" />
                <div>
                  <h2 className="text-2xl font-bold text-sand">VELLUM Launcher para Windows</h2>
                  <p className="mt-1 font-mono text-xs tracking-[0.14em] text-ink/50">versão 0.2 · beta · instalador .exe</p>
                </div>
              </div>
              <p className="max-w-md leading-relaxed text-ink/65">
                Depois de instalar, clique em <span className="text-sand">Entrar</span> no launcher. Ele abre o site para você aprovar o
                PC, e depois é só ativar a sua licença em <span className="text-sand">Licenças</span>.
              </p>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                {url ? (
                  <a href={url} className={cn(btn.base, btn.primary, 'h-12 px-7')}>Baixar para Windows</a>
                ) : (
                  <p className="text-sm text-ink/55" data-testid="download-soon">O instalador público estará disponível em breve.</p>
                )}
                <Badge tone="outline">beta</Badge>
              </div>
            </div>
            <div className="border-t border-sand/10 bg-black p-8 md:border-l md:border-t-0 md:p-12">
              <h3 className="font-mono text-[11px] uppercase tracking-[0.22em] text-sand/60">Requisitos</h3>
              <dl className="mt-6 flex flex-col divide-y divide-sand/10">
                {reqs.map((r) => (
                  <div key={r.k} className="flex items-baseline justify-between gap-4 py-3.5">
                    <dt className="text-sm text-ink/50">{r.k}</dt>
                    <dd className={cn('text-right text-sm', r.k === 'Segurança' ? 'text-sand' : 'text-ink/85')}>{r.v}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-6 text-xs leading-relaxed text-ink/45">
                O TPM 2.0 protege a ligação entre a sua conta e o seu PC. Sem ele o launcher funciona, mas a proteção é menor.
              </p>
            </div>
          </div>
        </div>
      </section>
    </PublicFrame>
  )
}
