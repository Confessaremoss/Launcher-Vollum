import { ComingSoon } from '../../app/workspace/ComingSoon'

export function ClothingWorkspace() {
  return (
    <ComingSoon
      title="Roupas & EUP"
      description="Um workspace futuro para organizar roupas e packs EUP para FiveM. Este módulo ainda não importa, edita ou exporta arquivos."
      planned={[
        'Inspecionar modelos de roupa .ydd e dicionários .ytd',
        'Organizar componentes e variações em packs',
        'Preparar a estrutura do resource para FiveM',
      ]}
    />
  )
}
