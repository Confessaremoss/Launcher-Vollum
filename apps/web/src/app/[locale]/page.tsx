import { getTranslations } from 'next-intl/server'
import type { ReactNode } from 'react'
import { SiteFooter, SiteHeader } from '@/components/SiteChrome'
import { Badge, Eyebrow, linkButton } from '@/components/ui'
import { Link } from '@/i18n/navigation'
import { PlanCards } from './precos/PlanCards'

const TOOLS = ['animator', 'texture', 'meta', 'vault'] as const

export default async function Home() {
  const t = await getTranslations('home')
  return (
    <>
      <SiteHeader />
      <main className="overflow-x-clip">
        {/* HERO */}
        <section id="produto" className="relative">
          <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-wine/25 blur-[140px]" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-6 pt-20 pb-24 lg:grid-cols-[1.05fr_1fr]">
            <div className="flex flex-col gap-6">
              <Eyebrow>{t('eyebrow')}</Eyebrow>
              <h1 className="text-4xl leading-[1.05] font-bold tracking-tight text-champagne sm:text-6xl">{t('headline')}</h1>
              <p className="max-w-lg text-lg text-silver/65">{t('sub')}</p>
              <div className="flex flex-wrap gap-3">
                <Link href="/download" className={linkButton('primary')}>{t('download')}</Link>
                <Link href="/#ferramentas" className={linkButton('ghost')}>{t('explore')}</Link>
              </div>
              <ul className="flex flex-wrap gap-2 pt-2">
                {(['ydr', 'ytd', 'meta', 'fx'] as const).map((c) => (
                  <li key={c}><Badge tone="muted">{t(`chips.${c}`)}</Badge></li>
                ))}
              </ul>
            </div>
            <LauncherMock />
          </div>
        </section>

        {/* FERRAMENTAS */}
        <section id="ferramentas" className="mx-auto max-w-6xl px-6 py-24">
          <Eyebrow>{t('toolsEyebrow')}</Eyebrow>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-champagne sm:text-4xl">{t('toolsTitle')}</h2>
          <div className="mt-14 flex flex-col gap-20">
            {TOOLS.map((id, i) => (
              <div key={id} className={`grid items-center gap-10 lg:grid-cols-2 ${i % 2 ? 'lg:[&>*:first-child]:order-2' : ''}`}>
                <div className="flex flex-col gap-4">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-sm text-wine brightness-150">0{i + 1}</span>
                    <Badge tone={id === 'meta' ? 'wine' : 'muted'}>{t(`tools.${id}.status`)}</Badge>
                  </div>
                  <h3 className="text-2xl font-semibold text-champagne">{t(`tools.${id}.title`)}</h3>
                  <p className="text-silver/65">{t(`tools.${id}.body`)}</p>
                  <ul className="mt-1 flex flex-col gap-2 text-sm text-silver/70">
                    {[0, 1, 2].map((n) => (
                      <li key={n} className="flex gap-2"><span className="text-wine brightness-150">◆</span>{t(`tools.${id}.points.${n}`)}</li>
                    ))}
                  </ul>
                </div>
                <ToolMock id={id} />
              </div>
            ))}
          </div>
        </section>

        {/* FLUXO */}
        <section id="fluxo" className="border-y border-champagne/10 bg-wine/[0.05]">
          <div className="mx-auto max-w-6xl px-6 py-24">
            <Eyebrow>{t('flowEyebrow')}</Eyebrow>
            <h2 className="mt-3 text-3xl font-bold tracking-tight text-champagne sm:text-4xl">{t('flowTitle')}</h2>
            <div className="mt-12 grid gap-5 md:grid-cols-3">
              {[0, 1, 2].map((n) => (
                <div key={n} className="rounded-2xl border border-champagne/10 bg-black p-6">
                  <p className="font-mono text-3xl font-bold text-wine brightness-150">0{n + 1}</p>
                  <p className="mt-4 text-lg font-semibold text-champagne">{t(`flow.${n}.title`)}</p>
                  <p className="mt-2 text-sm text-silver/60">{t(`flow.${n}.body`)}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* PLANOS */}
        <section className="mx-auto max-w-6xl px-6 py-24">
          <Eyebrow>{t('plansEyebrow')}</Eyebrow>
          <h2 className="mt-3 text-3xl font-bold tracking-tight text-champagne sm:text-4xl">{t('plansTitle')}</h2>
          <div className="mt-12"><PlanCards /></div>
        </section>

        {/* CTA */}
        <section className="mx-auto max-w-6xl px-6 pb-24">
          <div className="relative overflow-hidden rounded-3xl border border-wine/50 bg-wine/20 px-8 py-14 text-center">
            <div aria-hidden className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgb(128_0_32/0.45),transparent_60%)]" />
            <div className="relative flex flex-col items-center gap-5">
              <h2 className="text-3xl font-bold text-champagne">{t('ctaTitle')}</h2>
              <p className="max-w-xl text-silver/70">{t('ctaBody')}</p>
              <div className="flex gap-3">
                <Link href="/cadastro" className={linkButton('primary')}>{t('signup')}</Link>
                <Link href="/download" className={linkButton('ghost')}>{t('download')}</Link>
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  )
}

function Window({ title, children, live }: { title: string; children: ReactNode; live?: boolean }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-champagne/15 bg-black shadow-[0_30px_80px_-30px] shadow-wine/60">
      <div className="flex items-center justify-between border-b border-champagne/10 px-4 py-2.5">
        <div className="flex gap-1.5">
          <span className="size-2.5 rounded-full bg-wine" />
          <span className="size-2.5 rounded-full bg-champagne/30" />
          <span className="size-2.5 rounded-full bg-champagne/15" />
        </div>
        <p className="text-[10px] tracking-[0.3em] text-silver/50">{title}</p>
        {live ? <Badge>LIVE</Badge> : <span />}
      </div>
      {children}
    </div>
  )
}

/** Imitação do Launcher (ilustração, não é captura de tela). */
function LauncherMock() {
  const tabs = ['Dashboard', 'Gun Animator', 'Texture & Shader', 'Meta & Inventory', 'Cloud Vault']
  return (
    <Window title="VELLUM LAUNCHER" live>
      <div className="grid grid-cols-[150px_1fr]">
        <ul className="flex flex-col gap-1 border-r border-champagne/10 p-3 text-[11px] text-silver/50">
          {tabs.map((tab, i) => (
            <li key={tab} className={`rounded-md px-2.5 py-2 ${i === 1 ? 'bg-wine/30 text-champagne' : ''}`}>{tab}</li>
          ))}
        </ul>
        <div className="flex flex-col gap-3 p-4">
          <div className="relative grid h-40 place-items-center overflow-hidden rounded-xl border border-champagne/10 bg-[radial-gradient(circle_at_50%_60%,rgb(128_0_32/0.35),transparent_65%)]">
            <svg viewBox="0 0 220 70" className="w-4/5 text-champagne/80" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
              <path d="M8 30h120l10-8h50l8 6h16v10h-30l-6 8h-24l-4 18h-16l2-18H62l-8 10H30l6-10H8z" />
              <path d="M140 38h-28M58 30v-6h40v6" opacity=".6" />
            </svg>
            <span className="absolute top-2 left-2"><Badge tone="muted">YDR · 12.4k tris</Badge></span>
          </div>
          <div className="flex items-center gap-2 text-[10px] text-silver/50">
            <span>RELOAD</span>
            <div className="h-1.5 flex-1 rounded-full bg-champagne/10"><div className="h-full w-2/3 rounded-full bg-wine" /></div>
            <span>0:01.8</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {['Muzzle FX', 'Shader', 'Export'].map((x) => (
              <div key={x} className="rounded-lg border border-champagne/10 px-2 py-2 text-center text-[10px] text-silver/60">{x}</div>
            ))}
          </div>
        </div>
      </div>
    </Window>
  )
}

function ToolMock({ id }: { id: (typeof TOOLS)[number] }) {
  if (id === 'meta') {
    return (
      <Window title="WEAPONS.META">
        <pre className="overflow-x-auto p-5 font-mono text-[11px] leading-relaxed text-silver/70">
{`<Item type="CWeaponInfo">
  <Name>`}<span className="text-champagne">WEAPON_VELLUM_G36</span>{`</Name>
  <Model>w_ar_g36</Model>
  <DamageType>BULLET</DamageType>
  <ClipSize value="`}<span className="text-wine brightness-150">30</span>{`" />
</Item>

-- ox_inventory/data/weapons.lua
['WEAPON_VELLUM_G36'] = { label = 'G36', weight = 3200 }`}
        </pre>
      </Window>
    )
  }
  if (id === 'texture') {
    return (
      <Window title="TEXTURE & SHADER LAB">
        <div className="grid grid-cols-4 gap-2 p-4">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="aspect-square rounded-lg border border-champagne/10" style={{ background: `linear-gradient(${i * 45}deg, rgb(128 0 32 / ${0.15 + (i % 4) * 0.15}), rgb(236 211 181 / ${0.05 + (i % 3) * 0.08}))` }} />
          ))}
        </div>
        <div className="flex gap-2 px-4 pb-4"><Badge tone="muted">DXT5</Badge><Badge tone="muted">2048²</Badge><Badge tone="muted">EMISSIVE</Badge></div>
      </Window>
    )
  }
  if (id === 'vault') {
    return (
      <Window title="CLOUD VAULT">
        <ul className="flex flex-col divide-y divide-champagne/10 p-2 text-[12px]">
          {['g36_vip.vellum', 'carbine_mk2.vellum', 'smg_black.vellum'].map((f, i) => (
            <li key={f} className="flex items-center justify-between px-3 py-3 text-silver/70">
              <span>{f}</span>
              <Badge tone={i === 0 ? 'wine' : 'muted'}>{i === 0 ? 'SYNC' : 'v' + (3 - i)}</Badge>
            </li>
          ))}
        </ul>
      </Window>
    )
  }
  return (
    <Window title="GUN ANIMATOR">
      <div className="flex flex-col gap-3 p-4">
        {['Fire', 'Reload', 'Inspect'].map((a, i) => (
          <div key={a} className="flex items-center gap-3 text-[11px] text-silver/60">
            <span className="w-14">{a}</span>
            <div className="relative h-6 flex-1 rounded-md bg-champagne/5">
              {[0, 1, 2, 3].map((k) => (
                <span key={k} className="absolute top-1/2 size-2.5 -translate-y-1/2 rotate-45 bg-wine" style={{ left: `${10 + k * 22 + i * 4}%` }} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </Window>
  )
}
