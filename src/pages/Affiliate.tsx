import { Badge, Button, ClipboardText, Empty, Input, LayerCard, Loader, Table, Text } from '@cloudflare/kumo'
import { GiftIcon, HandshakeIcon } from '@phosphor-icons/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent, type ReactNode } from 'react'
import { ErrorBanner, PageHeader, Panel } from '../components/ui'
import { useI18n } from '../i18n'
import { api, post, type MyAffiliate } from '../lib/api'
import { formatDate, formatMoney, formatNumber, formatUsd } from '../lib/format'

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="rounded-xl border border-kumo-hairline bg-kumo-base p-4">
      <Text variant="secondary" size="xs">{label}</Text>
      <div className="mt-1 text-xl font-semibold text-kumo-strong">{value}</div>
    </div>
  )
}

/** The user's referral link, program terms and earnings. */
export default function Affiliate() {
  const { t } = useI18n()
  const { data, isLoading } = useQuery({ queryKey: ['affiliate'], queryFn: ({ signal }) => api<MyAffiliate>('/me/affiliate', { signal }) })
  if (isLoading || !data) return <div className="grid place-items-center py-24"><Loader /></div>
  if (!data.enabled) {
    return (
      <>
        <PageHeader title={t('nav.affiliate')} />
        <Panel><Empty icon={<HandshakeIcon size={40} />} title={t('aff.off')} /></Panel>
      </>
    )
  }
  const pct = (n?: number) => `${n ?? 0}%`
  return (
    <>
      <PageHeader title={t('nav.affiliate')} description={t('aff.subtitle')} />
      <div className="space-y-6">
        <LayerCard>
          <LayerCard.Primary className="space-y-3">
            <Text bold>{t('aff.yourLink')}</Text>
            <ClipboardText text={data.link ?? ''} size="base" />
            <ul className="space-y-1 text-sm text-kumo-default">
              <li>{t('aff.term1', { pct: pct(data.commission_percent), months: data.commission_months ?? 0 })}</li>
              {(data.referee_bonus_percent ?? 0) > 0 && <li>{t('aff.term2', { pct: pct(data.referee_bonus_percent) })}</li>}
              <li className="text-kumo-subtle">{t('aff.term3')}</li>
            </ul>
          </LayerCard.Primary>
        </LayerCard>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Stat label={t('aff.referrals')} value={formatNumber(data.referrals ?? 0)} />
          <Stat label={t('aff.paying')} value={formatNumber(data.paying_referrals ?? 0)} />
          <Stat label={t('aff.earned')} value={formatUsd(data.earned_nano ?? 0)} />
        </div>

        <WithdrawPanel data={data} />

        <Panel title={t('aff.rewards')} flush>
          {!data.rewards?.length ? (
            <Empty size="sm" icon={<GiftIcon size={32} />} title={t('aff.noRewards')} description={t('aff.noRewardsDesc')} />
          ) : (
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.Head>{t('col.date')}</Table.Head>
                  <Table.Head>{t('aff.type')}</Table.Head>
                  <Table.Head>{t('aff.from')}</Table.Head>
                  <Table.Head>{t('col.credit')}</Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {data.rewards.map((r, i) => (
                  <Table.Row key={`${r.created_at}-${i}`}>
                    <Table.Cell className="whitespace-nowrap"><Text variant="secondary" size="sm">{formatDate(r.created_at)}</Text></Table.Cell>
                    <Table.Cell><Badge variant={r.kind === 'commission' ? 'success' : 'outline'}>{t(r.kind === 'commission' ? 'aff.commission' : 'aff.bonus')}</Badge></Table.Cell>
                    <Table.Cell><span className="font-mono text-xs">{r.kind === 'commission' ? r.referee_email : '—'}</span></Table.Cell>
                    <Table.Cell><Text variant="mono">+{formatMoney(r.amount_nano, r.epoch)}</Text></Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          )}
        </Panel>
      </div>
    </>
  )
}

/** Withdraw komisi: jumlah + catatan tujuan, persetujuan admin. */
function WithdrawPanel({ data }: { data: MyAffiliate }) {
  const qc = useQueryClient()
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [done, setDone] = useState(false)
  const available = Math.floor(data.available_idr ?? 0)
  const min = data.min_withdraw_idr ?? 10000
  const withdraw = useMutation({
    mutationFn: () => post('/me/affiliate/withdraw', { amount_idr: Number(amount), note }),
    onSuccess: () => { setDone(true); setAmount(''); setNote(''); qc.invalidateQueries({ queryKey: ['affiliate'] }) },
  })
  const submit = (e: FormEvent) => { e.preventDefault(); setDone(false); withdraw.mutate() }
  return (
    <Panel title="Withdraw komisi">
      <div className="space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Stat label="Tersedia" value={`Rp${available.toLocaleString('id-ID')}`} />
          <Stat label="Pending" value={`Rp${Math.floor(data.pending_idr ?? 0).toLocaleString('id-ID')}`} />
          <Stat label="Sudah dibayar" value={`Rp${Math.floor(data.paid_idr ?? 0).toLocaleString('id-ID')}`} />
        </div>
        <Text variant="secondary" size="sm">
          Minimum withdraw Rp{min.toLocaleString('id-ID')}. Permintaan ditinjau admin, komisi yang disetujui masuk ke saldo KukerKey.
        </Text>
        <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
          <Input label="Jumlah (Rp)" type="number" min={min} max={available} required value={amount} onChange={(e) => setAmount(e.target.value)} className="w-44" />
          <Input label="Catatan (opsional)" value={note} onChange={(e) => setNote(e.target.value)} className="min-w-52 flex-1" />
          <Button type="submit" variant="primary" loading={withdraw.isPending} disabled={available < min}>Minta withdraw</Button>
        </form>
        {done && <Text size="sm">Permintaan withdraw terkirim, menunggu persetujuan admin.</Text>}
        <ErrorBanner error={withdraw.error} />
        {!!data.withdrawals?.length && (
          <ul className="space-y-1 text-sm text-kumo-subtle">
            {data.withdrawals.slice(0, 5).map((w) => (
              <li key={w.id}>{formatDate(w.created_at)} · Rp{Math.floor(w.amount_idr).toLocaleString('id-ID')} · {w.status}</li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  )
}
