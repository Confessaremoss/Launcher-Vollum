import { api } from '../api'
import { Button, Card, ErrorText, Title } from '../ui'
import { useLoad } from '../useLoad'

const CHANGELOG = [
  { version: '0.3.0', notes: ['Gun Animator: abrir arma .glb em 3D, animar peças (10 movimentos), brilho por peça', 'Efeitos com prévia: imagens flutuantes, rastro de luz e traçantes', 'Aba Arma com os dados do weapons.meta; visual novo igual ao site'] },
  { version: '0.2.0', notes: ['Licenças por PC (HWID): resgatar key e ativar neste computador', 'Nova identidade visual (preto, bordô e bege)'] },
  { version: '0.1.0', notes: ['Login pelo navegador com aprovação do computador', 'Plano, add-ons e dispositivos', 'Abas do estúdio reservadas'] },
]

/** Dashboard: assinatura, add-ons, changelog e projetos recentes. */
export function Overview({ onSessionLost, onLicenses }: { onSessionLost: () => void; onLicenses: () => void }) {
  const { data: me, error } = useLoad(api.me, onSessionLost)
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <Title>Dashboard</Title>
      <ErrorText>{error}</ErrorText>
      {me && (
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <p className="text-sm text-silver/60">Plano atual</p>
            <p className="mt-1 text-3xl font-bold tracking-[0.25em] text-champagne" data-testid="plan">{me.plan.toUpperCase()}</p>
            {me.plan === 'free' && (
              <div className="mt-4 flex flex-wrap gap-2">
                <Button onClick={onLicenses}>Ativar licença</Button>
                <Button variant="ghost" onClick={() => void api.openSite('/precos')}>Ver planos</Button>
              </div>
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
        <p className="mt-2 text-silver/50">Abra o Gun Animator para começar um projeto.</p>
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
