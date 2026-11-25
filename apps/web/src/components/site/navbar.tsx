import { Link } from '@/i18n/navigation'
import { Logo, btn } from '@/components/vellum'
import { cn } from '@/lib/utils'

const links = [
  { href: '/#produto', label: 'Produto' },
  { href: '/#ferramentas', label: 'Ferramentas' },
  { href: '/#fluxo', label: 'Fluxo' },
  { href: '/precos', label: 'Planos' },
]

export function Navbar() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-sand/10 bg-black/60 backdrop-blur-xl">
      <nav aria-label="Principal" className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 md:px-8">
        <Logo />
        <ul className="hidden items-center gap-1 md:flex">
          {links.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="rounded-md px-3 py-2 text-sm text-ink/70 transition-colors hover:text-sand">
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
        <div className="hidden items-center gap-2 md:flex">
          <Link href="/login" className={cn(btn.base, btn.ghost)}>
            Entrar
          </Link>
          <Link href="/cadastro" className={cn(btn.base, btn.primary)}>
            Criar conta
          </Link>
        </div>

        <details className="group relative md:hidden">
          <summary className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-md border border-sand/20 px-3 font-mono text-xs uppercase tracking-[0.18em] text-sand [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">Menu</span>
            <span className="hidden group-open:inline">Fechar</span>
          </summary>
          <div className="absolute right-0 top-12 w-64 rounded-xl border border-sand/15 bg-black/95 p-3 shadow-2xl backdrop-blur-xl">
            <ul className="flex flex-col">
              {links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="block rounded-md px-3 py-2.5 text-sm text-ink/80 hover:bg-sand/5 hover:text-sand">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-3 grid grid-cols-2 gap-2 border-t border-sand/10 pt-3">
              <Link href="/login" className={cn(btn.base, btn.outline)}>
                Entrar
              </Link>
              <Link href="/cadastro" className={cn(btn.base, btn.primary)}>
                Criar conta
              </Link>
            </div>
          </div>
        </details>
      </nav>
    </header>
  )
}
