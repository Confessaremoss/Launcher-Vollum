import { api } from '../api'
import { Button, Card, ErrorText, Title } from '../ui'
import { useLoad } from '../useLoad'

const CHANGELOG = [
  { version: '0.1.0', notes: ['Login pelo navegador com aprovação do computador', 'Plano, add-ons e dispositivos', 'Abas do estúdio reservadas'] },
]

/** Dashboard: assinatura, add-ons, changelog e projetos recentes. */
export function Overview({ onSessionLost }: { onSessionLost: () => void }) {
  const { data: me, error } = useLoad(api.me, onSessionLost)
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <Title>Dashboard</Title>
      <ErrorText>{error}</ErrorText>
      {me && (
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <p className="text-sm text-silver/60">Plano atual</p>
            <p className="mt-1 text-3xl tracking-[0.3em] text-champagne" data-testid="plan">{me.plan.toUpperCase()}</p>
            {me.plan === 'free' && (
              <Button variant="ghost" className="mt-4" onClick={() => void api.openSite('/precos')}>Ver planos</Button>
            )}
          </Card>
          <Card>
            <p className="text-sm text-silver/60">Add-ons</p>
            <p className="mt-1">{me.addons.length ? me.addons.join(', ') : 'Nenhum'}</p>
          </Card>
          <Card>
            <p className="text-sm text-silver/60">Este PC</p>
            <p className="mt-1">{me.device.name}</p>
          </Card>
        </div>
      )}
      <Card>
        <p className="text-sm text-silver/60">Projetos recentes</p>
        <p className="mt-2 text-silver/50">Nenhum projeto ainda. Eles aparecem aqui quando o Gun Animator chegar.</p>
      </Card>
      <Card>
        <p className="text-sm text-silver/60">Novidades</p>
        {CHANGELOG.map((c) => (
          <div key={c.version} className="mt-3">
            <p className="text-champagne">{c.version}</p>
            <ul className="mt-1 list-disc pl-5 text-sm text-silver/80">
              {c.notes.map((n) => <li key={n}>{n}</li>)}
            </ul>
          </div>
        ))}
      </Card>
    </div>
  )
}
