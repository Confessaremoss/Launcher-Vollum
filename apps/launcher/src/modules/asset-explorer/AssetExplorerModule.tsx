import { Card, Title } from '../../ui'

export function AssetExplorerModule() {
  return (
    <div className="flex max-w-3xl flex-col gap-5 p-10">
      <Title>VELLUM Explorer</Title>
      <Card className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-sand">Em breve</p>
        <p className="text-sm text-ink/70">A leitura de arquivos nativos e de arquivos RPF ainda não está disponível. O VELLUM não modifica a instalação do GTA V ou do FiveM.</p>
      </Card>
    </div>
  )
}
