'use client'

import { useTranslations } from 'next-intl'
import { useActionState } from 'react'
import { Button, Card, FormMessage } from '@/components/ui'
import { renameDevice, revokeDevice } from '@/lib/devices/actions'
import type { FormState } from '@/lib/forms'

export type DeviceView = { id: string; name: string; tpm: boolean; revoked: boolean; created: string; lastSeen: string | null }

export function DeviceRow({ device }: { device: DeviceView }) {
  const t = useTranslations('panel')
  const [renameState, rename, renaming] = useActionState(renameDevice, {} as FormState)
  const [revokeState, revoke, revoking] = useActionState(revokeDevice, {} as FormState)
  return (
    <Card className="flex flex-col gap-4" >
      <div className="flex items-center justify-between" data-testid={`device-${device.id}`}>
        <div>
          <p className="text-silver" data-testid="device-name">{device.name}</p>
          <p className="text-xs text-silver/50">
            {device.tpm ? t('tpm') : t('noTpm')} · {t('since')} {device.created}
            {device.lastSeen && ` · ${t('lastSeen')} ${device.lastSeen}`}
          </p>
        </div>
        {device.revoked && <span className="text-xs tracking-widest text-champagne/70" data-testid="device-revoked">{t('revoked')}</span>}
      </div>
      {!device.revoked && (
        <div className="flex flex-wrap items-end gap-3">
          <form action={rename} className="flex items-end gap-2">
            <input type="hidden" name="deviceId" value={device.id} />
            <input
              name="name"
              defaultValue={device.name}
              aria-label={t('rename')}
              className="rounded-lg border border-silver/15 bg-black px-3 py-2 text-sm text-silver outline-none focus:border-champagne/60"
            />
            <Button variant="ghost" type="submit" disabled={renaming}>{t('rename')}</Button>
          </form>
          <form action={revoke}>
            <input type="hidden" name="deviceId" value={device.id} />
            <Button variant="ghost" type="submit" disabled={revoking}>{t('revoke')}</Button>
          </form>
        </div>
      )}
      <FormMessage>{(renameState.error || revokeState.error) && t('invalid')}</FormMessage>
    </Card>
  )
}
