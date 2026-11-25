import { PlansGrid } from '@/components/site/plans-grid'
import { Eyebrow } from '@/components/vellum'
import { PublicFrame } from '@/components/site/PublicFrame'

const faq = [
  { q: 'Como funciona “uma licença por PC”?', a: 'Ao ativar, a licença fica presa ao hardware (HWID) daquele computador. Para usar em outra máquina, você precisa de outra licença ou pedir o reset.' },
  { q: 'Por que não tem preço aqui?', a: 'Estamos em beta. Você solicita o plano no painel (ou recebe uma key) e a equipe libera a licença.' },
  { q: 'Tenho uma key. O que faço?', a: 'Entre no painel, abra Licenças e use “Resgatar key”. Depois é só ativar no launcher do PC.' },
]

export default function Precos() {
  return (
    <PublicFrame>
      <section className="relative overflow-hidden pt-36 md:pt-44">
        <div aria-hidden="true" className="vl-glow pointer-events-none absolute left-1/2 top-16 h-72 w-[720px] -translate-x-1/2 rounded-full bg-wine/25 blur-[120px]" />
        <div className="relative mx-auto max-w-7xl px-5 md:px-8">
          <Eyebrow>Planos</Eyebrow>
          <h1 className="mt-6 max-w-3xl text-balance text-5xl font-black tracking-[-0.03em] text-sand md:text-6xl">
            Um plano para cada tamanho de oficina.
          </h1>
          <div className="mt-8 inline-flex items-center gap-4 rounded-xl border border-wine/50 bg-wine/10 px-5 py-4">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-md bg-wine font-mono text-xs font-bold text-sand">1:1</span>
            <p className="text-sm leading-relaxed text-ink/80">
              <strong className="font-semibold text-sand">Cada licença vale em um PC.</strong> Ela é ativada no launcher e fica presa
              àquela máquina.
            </p>
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-5 py-20 md:px-8">
        <PlansGrid />
      </section>
      <section className="mx-auto max-w-3xl px-5 pb-28 md:px-8">
        <h2 className="mb-6 text-2xl font-semibold text-sand">Dúvidas comuns</h2>
        <div className="divide-y divide-sand/10 border-y border-sand/10">
          {faq.map((f) => (
            <details key={f.q} className="group py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-ink/90 [&::-webkit-details-marker]:hidden">
                {f.q}
                <span aria-hidden="true" className="font-mono text-wine transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink/60">{f.a}</p>
            </details>
          ))}
        </div>
      </section>
    </PublicFrame>
  )
}
