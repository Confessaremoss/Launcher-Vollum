import { Card, Title } from '../../ui'
import { WorkspaceFrame } from './WorkspaceFrame'

export function ComingSoon({ title, description, planned }: { title: string; description: string; planned: string[] }) {
  return (
    <WorkspaceFrame className="overflow-y-auto px-10 py-9">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <div className="flex flex-col gap-3">
          <span className="w-fit rounded-full border border-wine/50 bg-wine/15 px-3 py-1 font-mono text-xs text-sand">Em breve</span>
          <Title>{title}</Title>
          <p className="max-w-2xl text-sm leading-6 text-ink/65">{description}</p>
        </div>
        <Card>
          <h2 className="text-sm font-semibold text-sand">Planejado para este módulo</h2>
          <ul className="mt-3 space-y-2 text-sm text-ink/60">
            {planned.map((item) => <li key={item} className="flex gap-2"><span className="text-wine">—</span><span>{item}</span></li>)}
          </ul>
        </Card>
      </div>
    </WorkspaceFrame>
  )
}
