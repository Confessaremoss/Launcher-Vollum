import { Link } from '@/i18n/navigation'
import { Badge, Eyebrow, btn } from '@/components/vellum'
import { cn } from '@/lib/utils'
import { LauncherMockup } from './launcher-mockup'
import { AnimatorMockup, MetaMockup, TextureMockup, VaultMockup } from './tool-mockups'
import { PlansGrid } from './plans-grid'
import { FlowSteps } from './flow-steps'
import { Reveal } from './reveal'

export function Hero() {
  return (
    <section className="relative overflow-hidden pt-32 md:pt-40">
      <div aria-hidden="true" className="grain pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
      <div
        aria-hidden="true"
        className="vl-glow pointer-events-none absolute left-1/2 top-20 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-wine/30 blur-[140px]"
      />
      <div className="relative mx-auto flex max-w-7xl flex-col items-center px-5 text-center md:px-8">
        <div className="vl-rise">
          <Badge tone="outline">Beta fechado · Windows</Badge>
        </div>
        <h1 className="vl-rise mt-8 max-w-4xl text-balance text-5xl font-black leading-[0.95] tracking-[-0.035em] text-sand md:text-7xl lg:text-[88px]">
          Sua arma, do Blender ao servidor.
        </h1>
        <p className="vl-rise mt-7 max-w-xl text-pretty text-lg leading-relaxed text-ink/65 [animation-delay:120ms]">
          Abra o modelo em 3D, anime cada peça, jogue cartas e traçantes no disparo, ajuste o dano e exporte o
          resource pronto para o FiveM. Tudo num launcher só.
        </p>
        <div className="vl-rise mt-10 flex flex-col gap-3 sm:flex-row [animation-delay:220ms]">
          <Link href="/cadastro" className={cn(btn.base, btn.primary, 'h-12 px-6')}>
            Criar conta grátis
          </Link>
          <Link href="/download" className={cn(btn.base, btn.outline, 'h-12 px-6')}>
            Baixar o launcher
          </Link>
        </div>

        <div className="vl-rise relative mt-20 w-full max-w-6xl [animation-delay:320ms]">
          <div aria-hidden="true" className="absolute -inset-px rounded-[18px] bg-[linear-gradient(180deg,rgb(128_0_32/0.7),transparent_60%)] opacity-60 blur-sm" />
          <div className="relative rounded-2xl border border-sand/15 bg-black p-1.5 shadow-[0_40px_120px_-40px_rgb(128_0_32/0.9)]">
            <LauncherMockup />
          </div>
        </div>
      </div>
    </section>
  )
}

const capabilities = [
  { k: 'Animar', t: 'Peças que se mexem de verdade', d: 'Ferrolho, carregador, gatilho e mira em trilhas separadas, com curvas e keyframes.' },
  { k: 'Efeitos', t: 'O disparo com assinatura', d: 'Imagens flutuantes, rastro de luz e traçantes presos ao cano, sem editar partícula na mão.' },
  { k: 'Dano', t: 'Números que você controla', d: 'Dano, multiplicador de headshot, recuo e pente num painel, e não em XML.' },
  { k: 'Exportar', t: 'Pronto para o resource', d: 'Gera stream, meta e fxmanifest organizados. É arrastar para a pasta do servidor.' },
]

export function Product() {
  return (
    <section id="produto" className="mx-auto max-w-7xl scroll-mt-24 px-5 py-28 md:px-8 md:py-36">
      <div className="grid gap-16 lg:grid-cols-[1fr_1.4fr]">
        <Reveal variant="left" className="flex flex-col gap-6 lg:sticky lg:top-28 lg:self-start">
          <Eyebrow>Produto</Eyebrow>
          <h2 className="text-balance text-4xl font-bold tracking-tight text-sand md:text-5xl">
            O caminho inteiro, sem trocar de programa.
          </h2>
          <p className="max-w-md text-pretty leading-relaxed text-ink/60">
            Hoje uma arma customizada passa por quatro ferramentas e uma pasta cheia de arquivos soltos. O VELLUM junta
            essas etapas numa janela só e entrega o resultado no formato que o servidor espera.
          </p>
        </Reveal>
        <ol className="grid gap-px overflow-hidden rounded-xl border border-sand/10 bg-sand/10 sm:grid-cols-2">
          {capabilities.map((c, i) => (
            <Reveal as="li" key={c.k} delay={i * 110} className="group flex flex-col gap-4 bg-black p-7 transition-colors hover:bg-[#080304]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase tracking-[0.22em] text-wine">{c.k}</span>
                <span className="font-mono text-xs text-ink/30">{String(i + 1).padStart(2, '0')}</span>
              </div>
              <h3 className="text-xl font-semibold text-sand">{c.t}</h3>
              <p className="text-sm leading-relaxed text-ink/60">{c.d}</p>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  )
}

const tools = [
  {
    n: '01',
    name: 'Gun Animator',
    status: 'Disponível no beta',
    tone: 'wine' as const,
    desc: 'Linha do tempo por peça, curvas suaves e preview em tempo real da recarga, da inspeção e do disparo.',
    mock: <AnimatorMockup />,
  },
  {
    n: '02',
    name: 'Texture & Shader Lab',
    status: 'Disponível no beta',
    tone: 'wine' as const,
    desc: 'Troque acabamento, desgaste e brilho com o modelo aberto. O que você vê é o que vai para o jogo.',
    mock: <TextureMockup />,
  },
  {
    n: '03',
    name: 'Meta & Inventory',
    status: 'Disponível no beta',
    tone: 'wine' as const,
    desc: 'Dano, recuo e pente num formulário. O weapons.meta sai gerado e validado, junto com a entrada do inventário.',
    mock: <MetaMockup />,
  },
  {
    n: '04',
    name: 'Cloud Vault',
    status: 'Em breve',
    tone: 'outline' as const,
    desc: 'Seus projetos e efeitos salvos com histórico de versões. Abra no outro PC sem levar pendrive.',
    mock: <VaultMockup />,
  },
]

export function Tools() {
  return (
    <section id="ferramentas" className="relative scroll-mt-24 border-y border-sand/10 py-28 md:py-36">
      <div className="mx-auto max-w-7xl px-5 md:px-8">
        <Reveal className="mb-16 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-col gap-6">
            <Eyebrow>Ferramentas</Eyebrow>
            <h2 className="max-w-2xl text-balance text-4xl font-bold tracking-tight text-sand md:text-5xl">
              Quatro módulos. Um arquivo de projeto.
            </h2>
          </div>
          <p className="max-w-sm text-pretty text-sm leading-relaxed text-ink/55">
            Começamos pelas armas. Em seguida vêm texturas de roupa e de tatuagem, no mesmo launcher e na mesma assinatura.
          </p>
        </Reveal>
        <div className="grid gap-5 md:grid-cols-2">
          {tools.map((t, i) => (
            <Reveal as="article" variant="scale" delay={(i % 2) * 140} key={t.n} className="group flex flex-col gap-6 rounded-xl border border-sand/10 p-6 transition-all duration-300 hover:border-wine/60 hover:shadow-[0_0_60px_-24px_rgb(128_0_32/0.9)] md:p-8">
              <div className="flex items-start justify-between gap-4">
                <div className="flex items-baseline gap-4">
                  <span className="font-mono text-sm text-wine">{t.n}</span>
                  <h3 className="text-2xl font-semibold tracking-tight text-sand">{t.name}</h3>
                </div>
                <Badge tone={t.tone}>{t.status}</Badge>
              </div>
              <p className="max-w-md text-sm leading-relaxed text-ink/60">{t.desc}</p>
              <div className="mt-auto overflow-hidden rounded-[11px] border border-sand/10 transition-transform duration-500 group-hover:-translate-y-1">
                {t.mock}
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}

export function Flow() {
  return (
    <section id="fluxo" className="mx-auto max-w-7xl scroll-mt-24 px-5 py-28 md:px-8 md:py-36">
      <Reveal className="mb-12 flex flex-col gap-6">
        <Eyebrow>Fluxo</Eyebrow>
        <h2 className="max-w-2xl text-balance text-4xl font-bold tracking-tight text-sand md:text-5xl">Três passos até o primeiro disparo.</h2>
      </Reveal>
      <FlowSteps />
    </section>
  )
}

export function PlansSection() {
  return (
    <section id="planos" className="scroll-mt-24 border-t border-sand/10 py-28 md:py-36">
      <div className="mx-auto max-w-7xl px-5 md:px-8">
        <Reveal className="mx-auto mb-4 flex max-w-3xl flex-col items-center gap-4 text-center">
          <span className="font-mono text-xs font-bold uppercase tracking-[0.3em] text-wine">Planos Vellum</span>
          <h2 className="text-balance text-4xl font-black uppercase tracking-tight text-sand md:text-6xl">Escolha o tamanho da sua oficina</h2>
          <p className="text-pretty text-base leading-relaxed text-ink/60 md:text-lg">Cada licença vale em um PC. Você pede o plano e a gente libera pelo painel.</p>
        </Reveal>
        <Reveal variant="scale" delay={120}>
          <PlansGrid />
        </Reveal>
      </div>
    </section>
  )
}

export function FinalCta() {
  return (
    <section className="px-5 pb-28 md:px-8">
      <Reveal variant="scale" className="relative mx-auto max-w-7xl overflow-hidden rounded-2xl border border-wine/60 px-6 py-20 text-center md:py-28">
        <div aria-hidden="true" className="vl-glow absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgb(128_0_32/0.45),transparent_65%)]" />
        <div aria-hidden="true" className="grain absolute inset-0 opacity-60" />
        <div className="relative flex flex-col items-center gap-8">
          <h2 className="max-w-3xl text-balance text-4xl font-black tracking-[-0.03em] text-sand md:text-6xl">
            A próxima arma do seu servidor começa aqui.
          </h2>
          <p className="max-w-md text-ink/65">Crie a conta, baixe o launcher e conecte o seu PC.</p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Link href="/cadastro" className={cn(btn.base, btn.primary, 'h-12 px-7')}>
              Criar conta
            </Link>
            <Link href="/precos" className={cn(btn.base, btn.outline, 'h-12 px-7')}>
              Ver planos
            </Link>
          </div>
        </div>
      </Reveal>
    </section>
  )
}
