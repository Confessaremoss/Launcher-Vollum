import { Card, Title } from '../../ui'

export function ClothingModule() {
  return (
    <div className="flex max-w-3xl flex-col gap-5 p-10">
      <Title>Roupas & EUP</Title>
      <Card className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-sand">Em breve</p>
        <p className="text-sm text-ink/70">A edição e o empacotamento de roupas ainda não estão disponíveis. Nenhum arquivo será alterado por esta aba.</p>
      </Card>
    </div>
  )
}
