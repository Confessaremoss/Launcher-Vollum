'use client'

import { Link } from '@/i18n/navigation'
import { usePathname } from '@/i18n/navigation'
import { Badge, Logo } from '@/components/vellum'
import { cn } from '@/lib/utils'

export type NavItem = { href: string; label: string; muted?: boolean }

export function DashShell({
  nav,
  variant,
  children,
  email,
  subtitle,
  showAdmin = false,
  signOut,
}: {
  nav: NavItem[]
  variant: 'cliente' | 'admin'
  children: React.ReactNode
  email: string
  subtitle: string
  showAdmin?: boolean
  signOut?: React.ReactNode
}) {
  const pathname = usePathname()
  const isActive = (href: string) => (href === '/painel' || href === '/admin' ? pathname === href : pathname.startsWith(href))

  return (
    <div className="min-h-svh lg:grid lg:grid-cols-[260px_1fr]">
      <aside
        className={cn(
          'sticky top-0 z-40 border-b border-sand/10 bg-black/85 backdrop-blur-xl lg:h-svh lg:border-b-0 lg:border-r',
          variant === 'admin' && 'bg-[linear-gradient(180deg,rgb(128_0_32/0.16),rgb(0_0_0/0.9)_40%)]',
        )}
      >
        <div className="flex h-full flex-col gap-4 p-4 lg:gap-8 lg:p-6">
          <div className="flex items-center justify-between gap-3">
            <Logo href={variant === 'admin' ? '/admin' : '/painel'} />
            {variant === 'admin' ? <Badge tone="wine">Admin</Badge> : null}
          </div>

          <nav aria-label={variant === 'admin' ? 'Administração' : 'Painel'} className="-mx-1 overflow-x-auto lg:mx-0 lg:overflow-visible">
            <ul className="flex gap-1 px-1 lg:flex-col lg:px-0">
              {nav.map((n) => {
                const active = isActive(n.href)
                return (
                  <li key={n.href} className="shrink-0">
                    <Link
                      href={n.href}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'relative flex items-center rounded-md px-3 py-2 text-sm transition-colors lg:py-2.5',
                        active ? 'bg-wine/20 text-sand' : 'text-ink/60 hover:bg-sand/5 hover:text-sand',
                        n.muted && 'lg:mt-4 lg:border-t lg:border-sand/10 lg:pt-4',
                      )}
                    >
                      {active ? <span aria-hidden="true" className="absolute left-0 top-1/2 hidden h-5 w-0.5 -translate-y-1/2 rounded bg-sand lg:block" /> : null}
                      {n.label}
                    </Link>
                  </li>
                )
              })}
            </ul>
          </nav>

          {variant === 'cliente' && showAdmin ? (
            <Link
              href="/admin"
              className="group hidden items-center justify-between rounded-lg border border-wine bg-wine/15 px-4 py-3 text-sm font-medium text-sand shadow-[0_0_30px_-12px_rgb(128_0_32)] transition-colors hover:bg-wine/30 lg:mt-auto lg:flex"
            >
              Painel administrativo
              <span aria-hidden="true" className="font-mono transition-transform group-hover:translate-x-0.5">→</span>
            </Link>
          ) : null}

          {signOut ? <div className={cn(!(variant === 'cliente' && showAdmin) && 'lg:mt-auto')}>{signOut}</div> : null}
          <div className="hidden items-center gap-3 border-t border-sand/10 pt-4 lg:flex">
            <span aria-hidden="true" className="grid size-8 place-items-center rounded-full border border-sand/20 font-mono text-xs text-sand">
              {(email[0] ?? 'V').toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm text-ink/85">{email}</p>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink/40">{subtitle}</p>
            </div>
          </div>
        </div>
      </aside>

      <div className="relative min-w-0">
        <div aria-hidden="true" className="pointer-events-none absolute right-0 top-0 h-72 w-[520px] rounded-full bg-wine/15 blur-[120px]" />
        {variant === 'cliente' && showAdmin ? (
          <div className="border-b border-sand/10 px-5 py-3 lg:hidden">
            <Link href="/admin" className="flex items-center justify-between rounded-md border border-wine bg-wine/15 px-3 py-2 text-sm text-sand">
              Painel administrativo <span aria-hidden="true">→</span>
            </Link>
          </div>
        ) : null}
        <main className="relative mx-auto max-w-6xl px-5 py-10 md:px-10 md:py-14">{children}</main>
      </div>
    </div>
  )
}
