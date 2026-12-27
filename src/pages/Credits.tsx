import {Badge, Banner, Button, Empty, LayerCard, LinkButton, Pagination, Table, Tabs, Text} from '@cloudflare/kumo'
import {ArrowSquareOutIcon, ClockIcon, DownloadSimpleIcon, ProhibitIcon, ReceiptIcon, WarningCircleIcon, XIcon} from '@phosphor-icons/react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {useEffect, useRef, useState} from 'react'
import {PageHeader, Panel, StatusBadge, useToast} from '../components/ui'
import { LowBalanceAlertButton } from '../components/LowBalanceAlert'
import { RedeemDialog } from '../components/RedeemDialog'
import { QrDialog, TopUpDialog } from '../components/TopUpDialog'
import { OrderPurpose } from '../components/OrderPurpose'
import {isLocalCurrency} from '../lib/payment'
import { useI18n, type MessageKey } from '../i18n'
import {api, billingConfigQuery, post, type BalanceEntry, type Topup, type TopupPage} from '../lib/api'
import { useAuth } from '../lib/auth'
import { useBranding } from '../lib/branding'
import { invoiceHtml, printInvoice, type InvoiceData } from '../lib/invoice'
import {formatBalance, formatDate, formatIdr, formatIdrEstimate, formatMoney, formatPaid, isIdr, nanoToUsd} from '../lib/format'

function useInvoice() {
  const { t, lang } = useI18n()
  const { me } = useAuth()
  const brand = useBranding()
  const open = (d: Omit<InvoiceData, 'billedTo' | 'seller'>) => {
    const html = invoiceHtml(
      { ...d, billedTo: { name: me?.name ?? '', email: me?.email ?? '' }, seller: { name: brand.site_name, url: brand.site_url } },
      {
        title: t('invoice.title'),
        number: t('invoice.number'),
        date: t('invoice.date'),
        billedTo: t('invoice.billedTo'),
        description: t('invoice.description'),
        amount: t('invoice.amount'),
        total: t('invoice.total'),
        method: t('invoice.method'),
        paid: t('invoice.paid'),
        footer: t('invoice.footer'),
      },
      lang === 'id' ? 'id-ID' : 'en-US',
    )
    printInvoice(html)
  }
  const forTopup = (x: Topup) =>
    open({
      number: x.order_id,
      date: x.paid_at ?? x.created_at,
      item: x.kind === 'package'
        ? { title: t('invoice.packageItem', { name: x.package_name ?? '—' }) }
        : { title: t('invoice.topupItem'), detail: t('invoice.topupDetail', { credit: formatMoney(x.credit_nano, x.epoch) }) },
      // The channel's processing fee is part of what was paid: listed apart from what it bought.
      ...(x.processing_fee > 0
        ? {
            itemAmount: formatPaid({ ...x, amount_idr: x.amount_idr - x.processing_fee, amount_usd_cents: x.amount_usd_cents - x.processing_fee, amount_minor: x.amount_minor - x.processing_fee }),
            fee: { label: t('pay.processingFee'), amount: formatPaid({ ...x, amount_idr: x.processing_fee, amount_usd_cents: x.processing_fee, amount_minor: x.processing_fee }) },
          }
        : {}),
      amount: formatPaid(x),
      method: x.method ? t(`method.${x.method}` as MessageKey) : '—',
    })
  /** A transaction row with an `invoice_id`: a paid order (looked up for what was paid) or a package bought with the balance. */
  const forEntry = async (e: BalanceEntry) => {
    if (!e.invoice_id) return
    if (e.kind === 'package') {
      return open({
        number: `PKG-${e.invoice_id.replace(/-/g, '').slice(0, 12).toUpperCase()}`,
        date: e.created_at,
        item: { title: t('invoice.packageItem', { name: e.reference ?? '—' }) },
        amount: formatMoney(Math.abs(e.amount_nano), e.epoch),
        method: t('invoice.balance'),
      })
    }
    forTopup(await api<Topup>(`/billing/topups/${encodeURIComponent(e.invoice_id)}`))
  }
  return { forTopup, forEntry }
}

function InvoiceButton({ onClick, loading }: { onClick: () => void; loading?: boolean }) {
  const { t } = useI18n()
  return (
    <Button size="sm" variant="ghost" icon={<DownloadSimpleIcon />} loading={loading} onClick={onClick} title={t('invoice.downloadHint')}>
      {t('invoice.download')}
    </Button>
  )
}

const TOPUPS_PER_PAGE = 10

export default function Credits() {
  const qc = useQueryClient()
  const toast = useToast()
  const { t } = useI18n()
  const { me } = useAuth()
  const idr = isIdr()
  const { data: cfg } = useQuery(billingConfigQuery)
  const invoice = useInvoice()
  const [tab, setTab] = useState<'transactions' | 'payments'>('transactions')
  const [page, setPage] = useState(1)
  const { data, isLoading } = useQuery({
    queryKey: ['topups', page],
    queryFn: ({ signal }) => api<TopupPage>(`/billing/topups?limit=${TOPUPS_PER_PAGE}&offset=${(page - 1) * TOPUPS_PER_PAGE}`, { signal }),
    placeholderData: keepPreviousData,
    // Poll while a payment is pending so the balance updates once the webhook lands.
    refetchInterval: (q) => (q.state.data?.pending ? 5000 : false),
  })
  const topups = data?.items ?? []

  // Celebrate only a payment that completes while the page is open, not the
  // completed ones that are already there on the first load.
  const completedCount = data?.completed
  const prevCompleted = useRef<number | undefined>(undefined)
  useEffect(() => {
    if (completedCount == null) return
    if (prevCompleted.current != null && completedCount > prevCompleted.current) {
      qc.invalidateQueries({ queryKey: ['me'] })
      qc.invalidateQueries({ queryKey: ['transactions'] })
      toast.success(t('credits.paidTitle'), t('credits.paidDesc'))
    }
    prevCompleted.current = completedCount
  }, [completedCount, qc, toast, t])

  const pending = data?.pending ?? undefined
  const balance = me?.balance_nano ?? 0

  // A cancelled top-up is marked expired; paying its link afterwards still credits it.
  const cancel = useMutation({
    mutationFn: (orderId: string) => post<Topup>(`/billing/topups/${encodeURIComponent(orderId)}/cancel`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['topups'] })
      toast.success(t('credits.cancelled'))
    },
    onError: toast.error,
  })
  const cancelButton = (orderId: string) => (
    <Button
      size="sm"
      variant="ghost"
      icon={<XIcon />}
      loading={cancel.isPending && cancel.variables === orderId}
      onClick={() => {
        if (window.confirm(t('credits.cancelConfirm'))) cancel.mutate(orderId)
      }}
    >
      {t('credits.cancel')}
    </Button>
  )

  return (
    <>
      <PageHeader
        title={t('nav.billing')}
        description={t(cfg?.pay_currency === 'usd' ? 'credits.subtitleUsd' : cfg && isLocalCurrency(cfg.pay_currency) ? 'credits.subtitleLocal' : 'credits.subtitle')}
        actions={
          <div className="flex flex-wrap gap-2">
            <LowBalanceAlertButton />
            <RedeemDialog />
            {cfg && <TopUpDialog cfg={cfg} />}
          </div>
        }
      />

      <div className="space-y-6">
        <LayerCard>
          <LayerCard.Primary className="flex flex-row flex-wrap items-end justify-between gap-4">
            <div className="space-y-1">
              <Text variant="secondary" size="sm">{t('credits.balanceCard')}</Text>
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-mono text-3xl font-semibold text-kumo-strong">{formatBalance(balance)}</span>
                {cfg && !idr && balance > 0 && <span className="text-kumo-subtle">≈ {formatIdrEstimate(nanoToUsd(balance), cfg.idr_per_usd).slice(1)}</span>}
              </div>
            </div>
            {cfg && !idr && <Text variant="secondary" size="xs">{t('credits.rateLine', { rate: formatIdr(cfg.idr_per_usd) })}</Text>}
          </LayerCard.Primary>
        </LayerCard>

        {cfg && !cfg.enabled && (
          <Banner variant="secondary" icon={<ProhibitIcon weight="fill" />} title={t('credits.unavailableTitle')} description={t('credits.unavailableDesc')} />
        )}
        {cfg?.sandbox && (
          <Banner variant="alert" icon={<WarningCircleIcon weight="fill" />} title="Pembayaran sandbox" description="Top-up QRIS saat ini masih mode sandbox (uji coba), bukan pembayaran uang asli. Saldo hasil top-up sandbox hanya untuk pengujian." />
        )}
        {pending && (
          <Banner
            variant="alert"
            icon={<ClockIcon weight="fill" />}
            title={t('credits.pendingTitle', { amount: formatPaid(pending) })}
            description={t('credits.pendingDesc')}
            action={
              <div className="flex flex-wrap gap-2">
                {pending.payment_link_url ? (
                  <LinkButton href={pending.payment_link_url} external size="sm" icon={<ArrowSquareOutIcon />}>
                    {t('credits.openPayment')}
                  </LinkButton>
                ) : pending.payment_code ? (
                  <QrDialog key={pending.order_id} topup={pending} />
                ) : null}
                {cancelButton(pending.order_id)}
              </div>
            }
          />
        )}

        <div>
        <Tabs
          className="mb-4"
          variant="underline"
          value={tab}
          onValueChange={(v) => setTab(v as typeof tab)}
          tabs={[
            { value: 'transactions', label: t('credits.tabTransactions') },
            { value: 'payments', label: t('credits.tabPayments') },
          ]}
        />
        {tab === 'transactions' ? <Transactions /> : (
        <Panel flush>
          {!isLoading && topups.length === 0 ? (
            <Empty size="sm" icon={<ReceiptIcon size={32} />} title={t('credits.emptyTitle')} description={t('credits.emptyDesc')} />
          ) : (
            <Table>
              <Table.Header>
                <Table.Row>
                  <Table.Head>{t('col.date')}</Table.Head>
                  <Table.Head>{t('pay.purpose')}</Table.Head>
                  <Table.Head>{t('col.amount')}</Table.Head>
                  <Table.Head>{t('col.credit')}</Table.Head>
                  <Table.Head>{t('col.status')}</Table.Head>
                  <Table.Head className="hidden sm:table-cell">{t('col.orderId')}</Table.Head>
                  <Table.Head>{t('col.action')}</Table.Head>
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {topups.map((x) => (
                  <Table.Row key={x.order_id}>
                    <Table.Cell><Text variant="secondary" size="sm">{formatDate(x.created_at)}</Text></Table.Cell>
                    <Table.Cell className="max-w-56">
                      <OrderPurpose kind={x.kind} packageName={x.package_name} />
                      {x.method && <span className="block text-xs text-kumo-subtle">{t(`method.${x.method}` as MessageKey)}</span>}
                    </Table.Cell>
                    <Table.Cell>{formatPaid(x)}</Table.Cell>
                    <Table.Cell>
                      {x.kind === 'topup' ? <Text variant="mono">{formatMoney(x.credit_nano, x.epoch)}</Text> : <span className="text-kumo-subtle">—</span>}
                    </Table.Cell>
                    <Table.Cell><StatusBadge status={x.status} /></Table.Cell>
                    <Table.Cell className="hidden sm:table-cell">
                      <span title={x.order_id} className="block max-w-40 truncate font-mono text-xs text-kumo-subtle">{x.order_id}</span>
                    </Table.Cell>
                    <Table.Cell>
                      {x.status === 'pending' ? (
                        <div className="flex flex-wrap items-center gap-1">
                          {x.payment_link_url && (
                            <LinkButton href={x.payment_link_url} external size="sm" variant="primary" icon={<ArrowSquareOutIcon />}>
                              {t('credits.payNow')}
                            </LinkButton>
                          )}
                          {cancelButton(x.order_id)}
                        </div>
                      ) : x.status === 'completed' ? (
                        <InvoiceButton onClick={() => invoice.forTopup(x)} />
                      ) : (
                        <span className="text-kumo-subtle">—</span>
                      )}
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table>
          )}
          {data && data.total > TOPUPS_PER_PAGE && (
            <div className="flex justify-center border-t border-kumo-hairline px-4 py-2.5 sm:justify-end">
              <Pagination page={page} setPage={setPage} perPage={TOPUPS_PER_PAGE} totalCount={data.total} />
            </div>
          )}
        </Panel>
        )}
        </div>
      </div>
    </>
  )
}

const TX_PER_PAGE = 10

/** Everything that changed the balance besides usage: top-ups, vouchers, affiliate rewards, admin changes. */
function Transactions() {
  const { t } = useI18n()
  const toast = useToast()
  const invoice = useInvoice()
  const download = useMutation({ mutationFn: invoice.forEntry, onError: toast.error })
  const [page, setPage] = useState(1)
  const { data, isLoading } = useQuery({
    queryKey: ['transactions', page],
    queryFn: ({ signal }) => api<{ items: BalanceEntry[]; total: number }>(`/billing/transactions?limit=${TX_PER_PAGE}&offset=${(page - 1) * TX_PER_PAGE}`, { signal }),
    placeholderData: keepPreviousData,
  })
  const items = data?.items ?? []
  const detail = (e: BalanceEntry) => {
    switch (e.kind) {
      case 'topup':
      case 'refund':
      case 'coupon':
      case 'package':
        return e.reference ? <span className="font-mono text-xs">{e.reference}</span> : '—'
      case 'affiliate_commission':
      case 'affiliate_reversal': return e.reference ? t('users.balReferee', { email: e.reference }) : '—'
      case 'admin_credit': return t(e.amount_nano < 0 ? 'credits.tx.adminDeducted' : 'credits.tx.adminAdded')
      case 'initial': return t('credits.tx.initialDesc')
      default: return '—'
    }
  }
  return (
    <Panel flush>
      {!isLoading && items.length === 0 ? (
        <Empty size="sm" icon={<ReceiptIcon size={32} />} title={t('credits.tx.emptyTitle')} description={t('credits.tx.emptyDesc')} />
      ) : (
        <Table>
          <Table.Header>
            <Table.Row>
              <Table.Head>{t('col.date')}</Table.Head>
              <Table.Head>{t('users.balType')}</Table.Head>
              <Table.Head>{t('users.balDetail')}</Table.Head>
              <Table.Head className="text-right">{t('col.credit')}</Table.Head>
              <Table.Head className="w-0" />
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {items.map((e, i) => (
              <Table.Row key={`${e.kind}-${e.created_at}-${i}`}>
                <Table.Cell className="whitespace-nowrap"><Text variant="secondary" size="sm">{formatDate(e.created_at)}</Text></Table.Cell>
                <Table.Cell><Badge variant={e.amount_nano < 0 ? 'neutral' : 'success'}>{t(`credits.tx.${e.kind}`)}</Badge></Table.Cell>
                <Table.Cell><Text size="sm">{detail(e)}</Text></Table.Cell>
                <Table.Cell className="whitespace-nowrap text-right">
                  <span className={`font-mono text-sm ${e.amount_nano < 0 ? 'text-kumo-subtle' : 'text-kumo-success'}`}>
                    {e.amount_nano < 0 ? '−' : '+'}{formatMoney(Math.abs(e.amount_nano), e.epoch)}
                  </span>
                </Table.Cell>
                <Table.Cell className="text-right">
                  {e.invoice_id && (
                    <InvoiceButton loading={download.isPending && download.variables === e} onClick={() => download.mutate(e)} />
                  )}
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table>
      )}
      {data && data.total > TX_PER_PAGE && (
        <div className="flex justify-center border-t border-kumo-hairline px-4 py-2.5 sm:justify-end">
          <Pagination page={page} setPage={setPage} perPage={TX_PER_PAGE} totalCount={data.total} />
        </div>
      )}
    </Panel>
  )
}