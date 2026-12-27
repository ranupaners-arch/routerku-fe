import { Banner, Button, Dialog, Input, Text } from '@cloudflare/kumo'
import { PlusIcon, QrCodeIcon, WarningCircleIcon, XIcon } from '@phosphor-icons/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import {useI18n} from '../i18n'
import { api, post, type BillingConfig, type BillingMethod, type LocalCurrency, type PayCurrency, type Topup } from '../lib/api'
import { chargeFor, formatIdr, formatMinor, formatNumber, formatPaid, formatRupiahRate, formatUsdCents, formatUsdRate, isIdr } from '../lib/format'
import { amountField, billingMethods, defaultMethod, isLocalCurrency, methodKey, creditPerUnit, minorPerUnit, processingFee, topupLimits } from '../lib/payment'
import { PaymentMethodPicker } from './PaymentMethodPicker'
import {DIALOG_FIT, ErrorBanner, useToast} from './ui'

const PRESETS = [10_000, 50_000, 100_000, 200_000]
const PRESETS_USD = [5, 10, 25, 50]
const PRESETS_LOCAL: Record<LocalCurrency, number[]> = {
  sgd: [10, 20, 50, 100],
  myr: [50, 100, 200, 500],
  php: [500, 1_000, 2_500, 5_000],
  inr: [500, 1_000, 2_500, 5_000],
}

/** The QRIS code of a pending top-up (rendered by the backend as SVG). */
export function QrDialog({ topup }: { topup: Pick<Topup, 'order_id' | 'created_at' | 'pay_currency' | 'amount_idr' | 'amount_usd_cents' | 'amount_minor'> }) {
  const { t } = useI18n()
  // Opens by itself right after a QRIS top-up is created.
  const [open, setOpen] = useState(() => Date.now() - new Date(topup.created_at).getTime() < 15_000)
  const { data, isLoading } = useQuery({
    queryKey: ['topup-qr', topup.order_id],
    queryFn: ({ signal }) => api<{ svg: string }>(`/billing/topups/${encodeURIComponent(topup.order_id)}/qr`, { signal }),
    enabled: open,
    staleTime: Infinity,
  })
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger render={(p) => <Button {...p} size="sm" variant="primary" icon={<QrCodeIcon />}>{t('credits.showQr')}</Button>} />
      <Dialog className={DIALOG_FIT} size="sm">
        <div className="flex shrink-0 items-center justify-between border-b border-kumo-hairline px-6 py-4">
          <Dialog.Title className="text-lg font-semibold">{t('credits.qrTitle', { amount: formatPaid(topup) })}</Dialog.Title>
          <Dialog.Close render={(p) => <Button {...p} variant="ghost" shape="square" size="sm" icon={<XIcon />} aria-label={t('common.close')} />} />
        </div>
        <div className="flex flex-col items-center gap-3 px-6 py-5">
          {data ? (
            <img src={`data:image/svg+xml;utf8,${encodeURIComponent(data.svg)}`} alt={t('credits.qrAlt')} className="h-64 w-64 rounded-lg bg-white p-2" />
          ) : (
            <div className="h-64 w-64 animate-pulse rounded-lg bg-kumo-tint" aria-busy={isLoading} />
          )}
          <p className="text-center"><Text variant="secondary" size="sm">{t('credits.qrHelp')}</Text></p>
          <Text variant="mono">{topup.order_id}</Text>
        </div>
      </Dialog>
    </Dialog.Root>
  )
}

/**
 * The top-up form. `nano` prefills it with what that much credit costs (in the
 * chosen method's currency) each time it opens; `small` and `label` restyle the
 * button that opens it.
 */
export function TopUpDialog({ cfg, nano, small, label }: {
  cfg: BillingConfig
  nano?: number
  small?: boolean
  label?: string
}) {
  const { t } = useI18n()
  const toast = useToast()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [amount, setAmount] = useState('')
  const methods = billingMethods(cfg)
  const preferred = defaultMethod(cfg, methods)
  const [methodId, setMethodId] = useState(preferred ? methodKey(preferred) : '')
  const chosen = methods.find((m) => methodKey(m) === methodId) ?? methods[0]
  const idr = isIdr()
  // What the user typed (or picked), in the currency they typed it in: switching
  // methods converts from it, so going back to that currency restores it as it was.
  const [typed, setTyped] = useState<{ value: string; currency: PayCurrency } | null>(null)
  const value = Number(amount)
  // The chosen method's gateway decides what the payer is charged in; credits may be in the other currency.
  const payCurrency = chosen?.pay_currency ?? cfg.pay_currency
  const usdPay = payCurrency === 'usd'
  const localPay = isLocalCurrency(payCurrency)
  // Every currency but rupiah is typed with cents.
  const unit = minorPerUnit(payCurrency)
  // The method's own minimum (a gateway's smallest charge) may be above the site's.
  const least = chosen ? chosen.min_charge / unit : 0
  const limits = topupLimits(cfg, payCurrency)
  const min = Math.max(limits.min, least)
  const max = limits.max
  const minor = Math.round(value * unit)
  const valid = amount !== '' && value >= min && value <= max && Math.abs(value * unit - minor) < 1e-6
  const formatPay = (v: number) => formatMinor(payCurrency, Math.round(v * unit))
  // The channel's processing fee comes on top of the amount; the credit is bought by the amount alone.
  const feeMinor = valid ? processingFee(chosen, minor) : 0
  const fee = feeMinor / unit
  const total = value + fee
  const tooLow = amount !== '' && value < min
  const tooHigh = amount !== '' && value > max
  const enter = (v: string) => {
    setAmount(v)
    setTyped({ value: v, currency: payCurrency })
  }
  /** The same amount in another pay currency, at the site's rates. */
  const convert = (v: string, from: PayCurrency, to: PayCurrency) => {
    const n = Number(v)
    if (from === to || v === '' || !Number.isFinite(n)) return v
    const converted = (n * creditPerUnit(cfg, from)) / creditPerUnit(cfg, to)
    return to === 'idr' ? String(Math.round(converted)) : converted.toFixed(2)
  }
  // What the amount buys: paid in the credit currency it goes in as it is, else at the rates.
  const creditValue = value * creditPerUnit(cfg, payCurrency)
  const credit = idr
    ? formatIdr(valid ? Math.floor(creditValue) : 0)
    : usdPay ? formatUsdCents(minor) : `$${creditValue.toFixed(payCurrency === 'idr' ? 4 : 2)}`
  const presets = usdPay ? PRESETS_USD : localPay ? PRESETS_LOCAL[payCurrency] : PRESETS

  const create = useMutation({
    mutationFn: () =>
      post<Topup>('/billing/topups', {
        ...amountField(payCurrency, minor),
        ...(chosen ? { method: chosen.method, pay_currency: chosen.pay_currency, provider: chosen.provider } : {}),
      }),
    onSuccess: (topup) => {
      qc.invalidateQueries({ queryKey: ['topups'] })
      if (topup.payment_link_url) window.open(topup.payment_link_url, '_blank', 'noopener')
      setOpen(false)
    },
    onError: toast.error,
  })
  // A prefilled amount follows the method's currency; a typed one is cleared when the currency changes.
  const prefill = (m: BillingMethod | undefined) => (nano != null ? String(chargeFor(cfg, nano, m?.pay_currency)) : '')
  const chooseMethod = (key: string) => {
    const next = methods.find((m) => methodKey(m) === key)
    if (typed) setAmount(convert(typed.value, typed.currency, next?.pay_currency ?? cfg.pay_currency))
    else if (nano != null) setAmount(prefill(next))
    setMethodId(key)
  }
  const onOpenChange = (next: boolean) => {
    setOpen(next)
    setTyped(null)
    if (next) {
      setMethodId(preferred ? methodKey(preferred) : '')
      setAmount(prefill(preferred))
    }
    if (!next) {
      setAmount('')
      create.reset()
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (valid) create.mutate()
  }

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Trigger
        render={(p) => (
          <Button {...p} variant="primary" size={small ? 'sm' : undefined} className={small ? 'self-start' : undefined} icon={<PlusIcon />} disabled={!cfg.enabled}>
            {label ?? t('credits.topUpButton')}
          </Button>
        )}
      />
      <Dialog className={DIALOG_FIT} size="base">
        <div className="flex shrink-0 items-center justify-between border-b border-kumo-hairline px-6 py-4">
          <Dialog.Title className="text-lg font-semibold">{t('credits.modalTitle')}</Dialog.Title>
          <Dialog.Close render={(p) => <Button {...p} variant="ghost" shape="square" size="sm" icon={<XIcon />} aria-label={t('common.close')} />} />
        </div>
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {/* The method comes first: it decides the currency the amount is typed in. */}
            <div className="space-y-1.5">
              <PaymentMethodPicker methods={methods} value={methodId} onChange={chooseMethod} />
              <Text variant="secondary" size="xs">
                {localPay || chosen?.provider === 'hitpay' ? t('credits.chargedLocal', { currency: payCurrency.toUpperCase() }) : t(usdPay ? 'credits.chargedUsd' : 'credits.chargedIdr')}
              </Text>
            </div>
            <div className="space-y-3">
              <Input
                label={localPay ? t('credits.amountIn', { currency: payCurrency.toUpperCase() }) : t(usdPay ? 'credits.amountUsd' : 'credits.amount')}
                type="number"
                inputMode={unit > 1 ? 'decimal' : 'numeric'}
                min={min}
                max={max}
                step={unit > 1 ? 0.01 : 1}
                required
                placeholder={t('credits.amountPlaceholder')}
                value={amount}
                onChange={(e) => enter(e.target.value)}
                description={t('credits.range', { min: formatPay(min), max: formatPay(max) })}
                error={tooLow ? t('credits.belowMin', { min: formatPay(min) }) : tooHigh ? t('credits.aboveMax', { max: formatPay(max) }) : undefined}
              />
              <div className="grid grid-cols-4 gap-2">
                {presets.filter((p) => p >= min && p <= max).map((p) => (
                  <Button key={p} type="button" variant={value === p ? 'primary' : 'secondary'} className="w-full justify-center" onClick={() => enter(String(p))}>
                    {usdPay ? `$${p}` : formatNumber(p)}
                  </Button>
                ))}
              </div>
            </div>
            <div className="rounded-lg bg-kumo-tint px-4 py-3">
              <div className="space-y-1.5">
                {/* Paid and credited in the same currency: the amount goes in as it is, no rate to show. */}
                {localPay && (
                  <div className="flex items-center justify-between gap-4">
                    <Text variant="secondary" size="sm">{t('credits.rate')}</Text>
                    <Text variant="mono">1 {payCurrency.toUpperCase()} = {idr ? formatRupiahRate(creditPerUnit(cfg, payCurrency)) : formatUsdRate(creditPerUnit(cfg, payCurrency))}</Text>
                  </div>
                )}
                {/* The dollar rate matters only where dollars meet rupiah: paying rupiah for dollar credit, or dollars for rupiah credit. */}
                {(idr ? usdPay : payCurrency === 'idr') && (
                  <div className="flex items-center justify-between gap-4">
                    <Text variant="secondary" size="sm">{localPay ? '' : t('credits.rate')}</Text>
                    <Text variant="mono">1 USD = {formatIdr(cfg.idr_per_usd)}</Text>
                  </div>
                )}
                <div className="flex items-center justify-between gap-4">
                  <Text variant="secondary" size="sm">{t('credits.youGet')}</Text>
                  <Text variant="mono" size="lg">{valid || idr ? credit : '—'}</Text>
                </div>
              </div>
              {/* What is paid, apart from what it buys. */}
              {fee > 0 && (
                <div className="mt-2.5 space-y-1.5 border-t border-kumo-hairline pt-2.5">
                  <div className="flex items-center justify-between gap-4">
                    <Text variant="secondary" size="sm">{t('pay.processingFee')}</Text>
                    <Text variant="mono">{formatPay(fee)}</Text>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm font-medium text-kumo-strong">{t('pay.total')}</span>
                    <span className="font-mono text-sm font-semibold text-kumo-strong">{formatPay(total)}</span>
                  </div>
                </div>
              )}
            </div>
            <Banner variant="alert" icon={<WarningCircleIcon weight="fill" />} description={t('credits.noRefund')} />
            <ErrorBanner error={create.error} />
          </div>
          <div className="shrink-0 space-y-2 border-t border-kumo-hairline px-6 py-4">
            <Button type="submit" variant="primary" size="lg" className="w-full justify-center" loading={create.isPending} disabled={!valid}>
              {valid ? t('credits.pay', { amount: formatPay(total) }) : t('credits.topUpButton')}
            </Button>
            <p className="text-center text-xs text-kumo-subtle">{t(usdPay || localPay ? 'credits.redirectNoteUsd' : 'credits.redirectNote')}</p>
          </div>
        </form>
      </Dialog>
    </Dialog.Root>
  )
}
