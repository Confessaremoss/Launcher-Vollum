import { Card, Title } from '../ui'

export type StudioTab = 'animator' | 'texture' | 'meta' | 'vault'

const INFO: Record<Exclude<StudioTab, 'animator'>, { title: string; body: string; phase: string }> = {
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
export function Studio({ tab }: { tab: Exclude<StudioTab, 'animator'> }) {
  const i = INFO[tab]
  return (
    <div className="flex max-w-2xl flex-col gap-3">
      <Title>{i.title}</Title>
      <Card className="flex flex-col gap-2">
        <p className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-sand/55">EM CONSTRUÇÃO · {i.phase.toUpperCase()}</p>
        <p className="text-sm text-sand/75">{i.body}</p>
      </Card>
    </div>
  )
}
