import { api } from '../api'
import { Button, Card, ErrorText, Title } from '../ui'
import { useLoad } from '../useLoad'

/** Conta no Launcher: só leitura. Senha, MFA e plano se gerenciam no site (o Launcher nunca lida com senha). */
export function Account({ onSessionLost }: { onSessionLost: () => void }) {
  const { data: me, error } = useLoad(api.me, onSessionLost)
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Title>Conta</Title>
      <ErrorText>{error}</ErrorText>
      {me && (
        <Card className="flex flex-col gap-2">
          <p className="text-sm text-silver/60">E-mail</p>
          <p>{me.email}</p>
          <p className="mt-3 text-sm text-silver/60">Verificação em duas etapas</p>
          <p className={me.mfaEnabled ? 'text-champagne' : ''}>{me.mfaEnabled ? 'Ativa' : 'Desativada'}</p>
          {!me.mfaEnabled && <p className="text-sm text-silver/60">Recomendado: ative para proteger seus projetos e sua licença.</p>}
          <div className="mt-4 flex flex-wrap gap-3">
            <Button onClick={() => void api.openSite('/painel/seguranca')}>{me.mfaEnabled ? 'Segurança no site' : 'Ativar no site'}</Button>
            <Button variant="ghost" onClick={() => void api.openSite('/precos')}>Planos e add-ons</Button>
          </div>
        </Card>
      )}
    </div>
  )
}
