import { useState } from 'react'
import { api, type Device } from '../api'
import { errorMessage } from '../messages'
import { Badge, Button, Card, ErrorText, Title } from '../ui'
import { useLoad } from '../useLoad'

const fmt = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' })

export function Devices({ onSessionLost }: { onSessionLost: () => void }) {
  const { data: devices, error, reload } = useLoad(api.devices, onSessionLost)
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <Title>Dispositivos</Title>
      <ErrorText>{error}</ErrorText>
      {devices?.map((d) => <DeviceRow key={d.id} device={d} onChange={reload} onSessionLost={onSessionLost} />)}
    </div>
  )
}

function DeviceRow({ device, onChange, onSessionLost }: { device: Device; onChange: () => Promise<void>; onSessionLost: () => void }) {
  const [name, setName] = useState(device.name)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function run(action: () => Promise<void>, afterRevokeSelf = false) {
    setBusy(true)
    setError(null)
    try {
      await action()
      if (afterRevokeSelf) return onSessionLost()
      await onChange()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <p>
            {device.name} {device.current && <span className="ml-2"><Badge tone="beige">Este PC</Badge></span>}
          </p>
          <p className="text-xs text-silver/50">
            {device.tpm ? 'Chave protegida por TPM' : 'Chave protegida pelo Windows (sem TPM)'} · desde {fmt.format(new Date(device.createdAt))}
          </p>
        </div>
        {device.revoked && <span className="text-xs tracking-widest text-sand/70">REVOGADO</span>}
      </div>
      {!device.revoked && (
        <div className="flex flex-wrap items-center gap-3">
          <input
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            aria-label="Nome do dispositivo"
            className="rounded-none border border-silver/15 bg-black px-3 py-2 text-sm text-silver outline-none focus:border-champagne/60"
          />
          <Button variant="ghost" disabled={busy || name.trim() === device.name} onClick={() => run(() => api.renameDevice(device.id, name.trim()))}>
            Renomear
          </Button>
          <Button variant="ghost" disabled={busy} onClick={() => run(() => api.revokeDevice(device.id), device.current)}>
            {device.current ? 'Revogar e sair' : 'Revogar'}
          </Button>
        </div>
      )}
      <ErrorText>{error}</ErrorText>
    </Card>
  )
}
