import { getFormatter, getTranslations } from 'next-intl/server'
import { ConnectDecision } from '@/components/ConnectDecision'
import { Button, Card, Field, FormMessage, Title } from '@/components/ui'
import { requireViewer } from '@/lib/auth/dal'
import { lookupConnect } from '@/lib/connect/api'

/** Onde a pessoa aprova o login do VELLUM Launcher. Exige login no site (e MFA, se ativo). */
export default async function Connect({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const code = ((await searchParams).code ?? '').slice(0, 20)
  await requireViewer(code ? `/connect?code=${encodeURIComponent(code)}` : '/connect')
  const t = await getTranslations('connect')
  const format = await getFormatter()

  if (!code) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6">
        <Title>{t('title')}</Title>
        <Card>
          <form method="get" className="flex flex-col gap-4">
            <Field label={t('codeLabel')} name="code" autoComplete="off" autoCapitalize="characters" placeholder="XXXX-XXXX" required />
            <Button type="submit">{t('continue')}</Button>
          </form>
        </Card>
      </main>
    )
  }

  const found = await lookupConnect(code)
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-6 px-6">
      <Title>{t('title')}</Title>
      <Card className="flex flex-col gap-4">
        {found.ok ? (
          <>
            <p className="text-sm text-silver/60">{t('code')}</p>
            <p className="text-2xl tracking-[0.3em] text-champagne" data-testid="connect-code">{code.toUpperCase()}</p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-silver/60">{t('device')}</dt>
              <dd className="text-silver" data-testid="connect-device">{found.data.deviceName}</dd>
              <dt className="text-silver/60">{t('key')}</dt>
              <dd className="text-silver">{found.data.tpm ? t('tpm') : t('noTpm')}</dd>
              <dt className="text-silver/60">{t('when')}</dt>
              <dd className="text-silver">{format.relativeTime(new Date(found.data.createdAt))}</dd>
              {found.data.requesterIp && (
                <>
                  <dt className="text-silver/60">{t('ip')}</dt>
                  <dd className="text-silver">{found.data.requesterIp}</dd>
                </>
              )}
            </dl>
            <p className="rounded-lg border border-champagne/30 p-3 text-sm text-champagne">{t('warning')}</p>
            <ConnectDecision code={code} />
          </>
        ) : (
          <FormMessage>{t(`errors.${found.error}`)}</FormMessage>
        )}
      </Card>
    </main>
  )
}
