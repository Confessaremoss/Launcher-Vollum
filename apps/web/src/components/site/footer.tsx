import { Link } from '@/i18n/navigation'
import { Logo } from '@/components/vellum'

const cols = [
  {
    title: 'Produto',
    links: [
      { href: '/#ferramentas', label: 'Ferramentas' },
      { href: '/#fluxo', label: 'Fluxo' },
      { href: '/precos', label: 'Planos' },
      { href: '/download', label: 'Download' },
    ],
  },
  {
    title: 'Conta',
    links: [
      { href: '/login', label: 'Entrar' },
      { href: '/cadastro', label: 'Criar conta' },
      { href: '/painel', label: 'Painel' },
      { href: '/painel/licencas', label: 'Licenças' },
    ],
  },
]

export function Footer() {
  return (
    <footer className="relative border-t border-sand/10">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 py-16 md:grid-cols-[1.6fr_1fr_1fr] md:px-8">
        <div className="flex max-w-sm flex-col gap-4">
          <Logo />
          <p className="text-sm leading-relaxed text-ink/55">
            Feito por quem passa a madrugada ajustando recoil. Ferramentas por assinatura para criadores de FiveM: armas hoje,
            roupas e tatuagens em breve.
          </p>
        </div>
        {cols.map((c) => (
          <div key={c.title} className="flex flex-col gap-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-sand/50">{c.title}</p>
            <ul className="flex flex-col gap-2">
              {c.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-sm text-ink/70 transition-colors hover:text-sand">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-sand/10">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-5 py-6 text-xs text-ink/40 md:flex-row md:justify-between md:px-8">
          <p>© 2026 VELLUM. Não afiliado à Rockstar Games ou ao Cfx.re.</p>
          <p className="font-mono tracking-[0.14em]">launcher 0.2 · beta</p>
        </div>
      </div>
    </footer>
  )
}
