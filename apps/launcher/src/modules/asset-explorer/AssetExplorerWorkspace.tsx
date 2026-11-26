import { ComingSoon } from '../../app/workspace/ComingSoon'

export function AssetExplorerWorkspace() {
  return (
    <ComingSoon
      title="Asset Explorer"
      description="Um navegador local planejado para inspecionar assets de GTA V e FiveM. O módulo ainda não acessa nem altera arquivos do jogo."
      planned={[
        'Navegar apenas por pastas escolhidas pelo usuário',
        'Inspecionar metadados e formatos compatíveis',
        'Abrir prévias de modelos e texturas suportados',
      ]}
    />
  )
}
