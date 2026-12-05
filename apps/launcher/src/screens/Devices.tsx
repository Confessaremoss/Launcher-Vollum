import { useState } from 'react'
import { api, type Device } from '../api'
import { errorMessage } from '../messages'
import { Badge, Button, ErrorText, PageHeader, Panel } from '../ui'
import { useLoad } from '../useLoad'
import { tr } from '../i18n'

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '—')
const COLS = 'grid grid-cols-[minmax(0,1.6fr)_minmax(0,1.1fr)_96px_96px_auto] items-center gap-3 px-3'

export function Devices({ onSessionLost }: { onSessionLost: () => void }) {
  const { data: devices, error, reload } = useLoad(api.devices, onSessionLost)
  const active = devices?.filter((d) => !d.revoked).length ?? 0
  return (
    <div className="flex min-h-full flex-col">
      <PageHeader title={tr('Dispositivos')} />
      <div className="flex max-w-4xl flex-col gap-4 p-6">
        <ErrorText>{error}</ErrorText>
        <Panel title={tr('Dispositivos vinculados')} right={devices ? `${active} ${active === 1 ? 'ativo' : 'ativos'}` : undefined}>
          <div className={`${COLS} h-7 border-b border-sand/10 font-mono text-[10px] uppercase tracking-[0.16em] text-sand/55`}>
            <span>{tr('Nome')}</span><span>{tr('Proteção')}</span><span>{tr('Desde')}</span><span>{tr('Último acesso')}</span><span />
          </div>
          {devices?.length === 0 ? <p className="px-3 py-3 text-xs text-sand/55">{tr('Nenhum dispositivo vinculado.')}</p> : null}
          {devices?.map((d) => <DeviceRow key={d.id} device={d} onChange={reload} onSessionLost={onSessionLost} />)}
        </Panel>
      </div>
    </div>
  )
}

function DeviceRow({ device, onChange, onSessionLost }: { device: Device; onChange: () => Promise<void>; onSessionLost: () => void }) {
  const [name, setName] = useState(device.name)
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function run(action: () => Promise<void>, afterRevokeSelf = false) {
    setBusy(true)
    setError(null)
    try {
      await action()
      if (afterRevokeSelf) return onSessionLost()
      setEditing(false)
      await onChange()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="border-b border-sand/10 last:border-0">
      <div className={`${COLS} min-h-[36px] text-xs ${device.revoked ? 'text-sand/35' : 'text-sand/75'}`}>
        <span className="flex min-w-0 items-center gap-2">
          {editing ? (
            <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} aria-label={tr('Nome do dispositivo')} autoFocus
              className="h-7 min-w-0 flex-1 vl-cut-sm border border-sand/20 bg-ink-800 px-2 font-mono text-xs text-sand outline-none focus:border-sand" />
          ) : (
            <span className={`truncate font-mono ${device.revoked ? '' : 'text-sand'}`} title={device.name}>{device.name}</span>
          )}
          {device.current ? <Badge tone="beige">{tr('Este PC')}</Badge> : null}
          {device.revoked ? <Badge tone="muted">{tr('Revogado')}</Badge> : null}
        </span>
        <span className="truncate">{device.tpm ? tr('TPM') : tr('Windows (sem TPM)')}</span>
        <span className="font-mono tabular-nums">{day(device.createdAt)}</span>
        <span className="font-mono tabular-nums">{device.current ? 'agora' : day(device.lastSeenAt)}</span>
        <span className="flex justify-end gap-2">
          {!device.revoked && (editing ? (
            <>
              <Button variant="ghost" disabled={busy || !name.trim() || name.trim() === device.name} onClick={() => void run(() => api.renameDevice(device.id, name.trim()))}>{tr('Salvar')}</Button>
              <Button variant="ghost" onClick={() => { setEditing(false); setName(device.name) }}>{tr('Cancelar')}</Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setEditing(true)}>{tr('Renomear')}</Button>
              <Button variant="ghost" disabled={busy} onClick={() => void run(() => api.revokeDevice(device.id), device.current)}>{device.current ? tr('Desvincular e sair') : tr('Desvincular')}</Button>
            </>
          ))}
        </span>
      </div>
      {error ? <div className="px-3 pb-2"><ErrorText>{error}</ErrorText></div> : null}
    </div>
  )
}
