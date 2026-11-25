import { api } from '../api'
import { Badge, Button, Card, ErrorText } from '../ui'
import { useLoad } from '../useLoad'

const CHANGELOG = [
  { version: '0.5.0', notes: ['Texture & Shader Lab: trocar e ajustar texturas e materiais, textura animada, exportar PNG', 'Anexos: supressor, mira, lanterna... com .ydr/.ytd viram componentes da arma', 'Rastro com grossura ajustável, imagens novas (sem emoji) e painel mais limpo'] },
  { version: '0.4.0', notes: ['Exportar arma: resource addon pronto (.zip) com metas, efeitos e inventário', 'Abrir .fbx e .obj além de .glb', 'Aba Meta & Inventory com os arquivos gerados'] },
  { version: '0.3.1', notes: ['Abertura animada do VELLUM', 'Dashboard e instalador com o visual novo'] },
  { version: '0.3.0', notes: ['Gun Animator: abrir arma .glb em 3D, animar peças (10 movimentos), brilho por peça', 'Efeitos com prévia: imagens flutuantes, rastro de luz e traçantes', 'Aba Arma com os dados do weapons.meta; visual novo igual ao site'] },
  { version: '0.2.0', notes: ['Licenças por PC (HWID): resgatar key e ativar neste computador', 'Nova identidade visual (preto, bordô e bege)'] },
  { version: '0.1.0', notes: ['Login pelo navegador com aprovação do computador', 'Plano, add-ons e dispositivos', 'Abas do estúdio reservadas'] },
]

/** Dashboard: boas-vindas, plano deste PC, atalhos para o estúdio e novidades. */
export function Overview({ onSessionLost, onLicenses, onAnimator }: { onSessionLost: () => void; onLicenses: () => void; onAnimator: () => void }) {
  const { data: me, error } = useLoad(api.me, onSessionLost)
  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <section className="vl-rise relative overflow-hidden rounded-2xl border border-wine/50 p-8 shadow-[0_40px_120px_-50px_rgb(128_0_32/0.9)]">
        <div aria-hidden="true" className="vl-glow absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgb(128_0_32/0.45),transparent_60%)]" />
        <div aria-hidden="true" className="grain absolute inset-0 opacity-60" />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div className="flex flex-col gap-3">
            <p className="flex items-center gap-3 font-mono text-[11px] uppercase tracking-[0.24em] text-sand/60"><span aria-hidden="true" className="h-px w-6 bg-wine" />Início</p>
            <h1 className="text-4xl font-black tracking-[-0.02em] text-sand">{me ? 'Bem-vindo de volta.' : 'Carregando…'}</h1>
            <p className="text-sm text-ink/60">{me ? `${me.email} · ${me.device.name || 'este PC'}` : ' '}</p>
          </div>
          <div className="flex gap-2">
            <Button onClick={onAnimator}>Abrir Gun Animator</Button>
            <Button variant="ghost" onClick={() => void api.openSite('/painel')}>Painel no site</Button>
          </div>
        </div>
      </section>
      <ErrorText>{error}</ErrorText>
      {me && (
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="vl-rise flex flex-col gap-2 [animation-delay:80ms]">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-sand/60">Plano neste PC</p>
            <p className="text-4xl font-black tracking-[0.18em] text-sand" data-testid="plan">{me.plan.toUpperCase()}</p>
            {me.plan === 'free' ? (
              <div className="mt-2 flex flex-wrap gap-2">
                <Button onClick={onLicenses}>Ativar licença</Button>
                <Button variant="ghost" onClick={() => void api.openSite('/precos')}>Planos</Button>
              </div>
            ) : <div><Badge>Licença ativa</Badge></div>}
          </Card>
          <Card className="vl-rise flex flex-col gap-2 [animation-delay:160ms]">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-sand/60">Segurança</p>
            <p className="text-lg font-semibold text-sand">{me.mfaEnabled ? 'Verificação em 2 etapas ativa' : '2FA desativado'}</p>
            {!me.mfaEnabled ? <Button variant="ghost" className="mt-auto w-fit" onClick={() => void api.openSite('/painel/seguranca')}>Ativar no site</Button> : <p className="text-sm text-ink/50">Sua conta e sua licença estão protegidas.</p>}
          </Card>
          <Card className="vl-rise flex flex-col gap-2 [animation-delay:240ms]">
            <p className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-sand/60">Add-ons</p>
            <p className="text-lg font-semibold text-sand">{me.addons.length ? me.addons.join(', ') : 'Nenhum'}</p>
            <p className="text-sm text-ink/50">Pacotes extras de efeitos aparecem aqui.</p>
          </Card>
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-[1.3fr_1fr]">
        <Card className="vl-rise flex flex-col gap-4 [animation-delay:320ms]">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-sand/60">Ferramentas</p>
          {[
            ['01', 'Gun Animator', 'Disponível', true],
            ['02', 'Texture & Shader Lab', 'Disponível', true],
            ['03', 'Meta & Inventory', 'Disponível', true],
            ['04', 'Cloud Vault', 'Em breve', false],
            ['05', 'Texturas de roupa', 'Em breve', false],
            ['06', 'Texturas de tatuagem', 'Em breve', false],
          ].map(([n, name, st, ok]) => (
            <div key={String(n)} className="flex items-center justify-between border-b border-sand/10 pb-3 last:border-0 last:pb-0">
              <div className="flex items-baseline gap-3"><span className="font-mono text-xs text-wine brightness-150">{n}</span><span className="text-sand">{name}</span></div>
              <Badge tone={ok ? 'wine' : 'muted'}>{st}</Badge>
            </div>
          ))}
        </Card>
        <Card className="vl-rise flex flex-col gap-3 [animation-delay:400ms]">
          <p className="font-mono text-[10.5px] uppercase tracking-[0.22em] text-sand/60">Novidades</p>
          {CHANGELOG.slice(0, 3).map((c) => (
            <div key={c.version}>
              <p className="font-mono text-sm text-sand">v{c.version}</p>
              <ul className="mt-1 flex flex-col gap-1 text-sm text-ink/65">
                {c.notes.map((n) => <li key={n} className="flex gap-2"><span className="text-wine brightness-150">◆</span>{n}</li>)}
              </ul>
            </div>
          ))}
        </Card>
      </div>
    </div>
  )
}
