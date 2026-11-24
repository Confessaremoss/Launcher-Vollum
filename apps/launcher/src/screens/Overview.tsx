import { api } from '../api'
import { Card, ErrorText, Title } from '../ui'
import { useLoad } from '../useLoad'

export function Overview({ onSessionLost }: { onSessionLost: () => void }) {
  const { data: me, error } = useLoad(api.me, onSessionLost)
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Title>Visão geral</Title>
      <ErrorText>{error}</ErrorText>
      {me && (
        <>
          <Card>
            <p className="text-sm text-silver/60">Plano atual</p>
            <p className="mt-1 text-3xl tracking-[0.3em] text-champagne">{me.plan.toUpperCase()}</p>
          </Card>
          <Card>
            <p className="text-sm text-silver/60">Add-ons</p>
            <p className="mt-1">{me.addons.length ? me.addons.join(', ') : 'Nenhum'}</p>
          </Card>
          <Card>
            <p className="text-sm text-silver/60">Este PC</p>
            <p className="mt-1">{me.device.name}</p>
          </Card>
        </>
      )}
    </div>
  )
}
