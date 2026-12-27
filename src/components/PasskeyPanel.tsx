import { Button, Input, Text } from '@cloudflare/kumo'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useI18n } from '../i18n'
import { del } from '../lib/api'
import { useAuth } from '../lib/auth'
import { formatDate } from '../lib/format'
import { listPasskeys, passkeySupported, registerPasskey } from '../lib/passkey'
import { PasskeyIcon } from './PasskeyIcon'
import { ErrorBanner, Panel } from './ui'

/** Kelola passkey akun KukerKey: daftar dari sini, masuk dari halaman login. */
export function PasskeyPanel() {
  const { t } = useI18n()
  const { me } = useAuth()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['passkeys'], queryFn: listPasskeys })
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  if (!me) return null
  const enabled = data?.enabled ?? true
  const add = async () => {
    setBusy(true)
    setError(null)
    try {
      await registerPasskey(name.trim() || 'Passkey')
      setName('')
      await qc.invalidateQueries({ queryKey: ['passkeys'] })
    } catch (err) {
      if ((err as { name?: string })?.name !== 'NotAllowedError') setError(err)
    } finally {
      setBusy(false)
    }
  }
  const remove = async (id: string) => {
    setBusy(true)
    try {
      await del(`/me/passkeys/${encodeURIComponent(id)}`)
      await qc.invalidateQueries({ queryKey: ['passkeys'] })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Panel title={t('passkey.title')}>
      <div className="space-y-3">
        <Text variant="secondary" size="sm">
          {enabled ? t('passkey.desc') : t('passkey.disabled')}
        </Text>
        {(data?.items ?? []).map((p) => (
          <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <span className="flex items-center gap-2">
              <PasskeyIcon />
              <span>
                {p.name}
                <span className="block text-kumo-subtle">
                  {t('passkey.registered', { date: formatDate(p.created_at) })}
                  {p.last_used_at ? ` · ${t('passkey.lastUsed', { date: formatDate(p.last_used_at) })}` : ''}
                  {p.backed_up ? ` · ${t('passkey.synced')}` : ''}
                </span>
              </span>
            </span>
            <Button variant="secondary" size="sm" loading={busy} onClick={() => remove(p.id)}>{t('passkey.remove')}</Button>
          </div>
        ))}
        {enabled && passkeySupported() && (
          <div className="flex flex-wrap items-end gap-3">
            <Input label={t('passkey.name')} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t('passkey.namePlaceholder')} />
            <Button variant="primary" icon={<PasskeyIcon />} loading={busy} onClick={add}>{t('passkey.add')}</Button>
          </div>
        )}
        {enabled && !passkeySupported() && (
          <Text variant="secondary" size="sm">{t('passkey.unsupported')}</Text>
        )}
        <ErrorBanner error={error} />
      </div>
    </Panel>
  )
}
