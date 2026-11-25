import { Card, Title } from '../ui'

export type StudioTab = 'animator' | 'texture' | 'meta' | 'vault'

const INFO: Record<StudioTab, { title: string; body: string; phase: string }> = {
  animator: {
    title: 'Gun Animator & Effects',
    body: 'Importar .ydr/.ytd, alinhar o carregador, animar peças e empilhar efeitos (glow, sprites, trail, tracers) com preview em tempo real.',
    phase: 'Fases 3 a 6',
  },
  texture: {
    title: 'Texture & Shader Lab',
    body: 'Trocar texturas do .ytd, ver mapas Normal/Specular e aplicar acabamentos prontos.',
    phase: 'Fase 6',
  },
  meta: {
    title: 'Meta & Inventory Builder',
    body: 'Gerar weapons.meta, weaponcomponents, weaponanimations, fxmanifest e os snippets de ox_inventory e qb-core.',
    phase: 'Fase 4',
  },
  vault: {
    title: 'Cloud Vault & Add-ons',
    body: 'Projetos e presets sincronizados com a sua conta, e o catálogo de pacotes de efeitos.',
    phase: 'Fase 7',
  },
}

/** Abas do estúdio: ficam visíveis desde já, bloqueadas até cada fase entregar a ferramenta. */
export function Studio({ tab }: { tab: StudioTab }) {
  const i = INFO[tab]
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Title>{i.title}</Title>
      <Card className="flex flex-col gap-3">
        <p className="text-xs tracking-[0.3em] text-champagne/70">EM CONSTRUÇÃO · {i.phase.toUpperCase()}</p>
        <p className="text-silver/80">{i.body}</p>
      </Card>
    </div>
  )
}
