import { Button, Dialog, Input, Text } from '@cloudflare/kumo'
import { TicketIcon } from '@phosphor-icons/react'
import { useQueryClient } from '@tanstack/react-query'
import { useActionState, useState } from 'react'
import { useI18n } from '../i18n'
import { post, type FreePeriod } from '../lib/api'
import { formatBalance, formatCompact, formatUsd } from '../lib/format'
import { DIALOG_FIT, DialogShell, ErrorBanner, useToast } from './ui'

type RedeemResult =
  | { credit_nano: number; balance_nano: number }
  | { package: { name: string; token_amount: number; period: FreePeriod } }

/** Billing header button: redeem a coupon / voucher code for credit. */
export function RedeemDialog() {
  const { t } = useI18n()
  const toast = useToast()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [error, submit, pending] = useActionState<unknown, FormData>(async (_prev, formData) => {
    const code = String(formData.get('code') ?? '').trim().toUpperCase()
    try {
      const res = await post<RedeemResult>('/billing/redeem', { code })
      if ('package' in res) {
        qc.invalidateQueries({ queryKey: ['free-tokens'] })
        toast.success(t('redeem.packageClaimed', { name: res.package.name }), t(`freepkg.per.${res.package.period}`, { n: formatCompact(res.package.token_amount) }))
      } else {
        qc.invalidateQueries({ queryKey: ['me'] })
        qc.invalidateQueries({ queryKey: ['transactions'] })
        toast.success(t('redeem.success', { amount: formatUsd(res.credit_nano) }), t('redeem.balance', { amount: formatBalance(res.balance_nano) }))
      }
      setOpen(false)
      return null
    } catch (err) {
      return err
    }
  }, null)
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger render={(p) => <Button {...p} variant="secondary" icon={<TicketIcon />}>{t('redeem.button')}</Button>} />
      <Dialog className={DIALOG_FIT} size="sm">
        <DialogShell
          title={t('redeem.title')}
          action={submit}
          footer={
            <>
              <Button type="button" variant="secondary" onClick={() => setOpen(false)}>{t('common.cancel')}</Button>
              <Button type="submit" variant="primary" loading={pending}>{t('redeem.submit')}</Button>
            </>
          }
        >
          <div className="space-y-3">
            <Text variant="secondary" size="sm">{t('redeem.desc')}</Text>
            <Input
              label={t('redeem.code')}
              name="code"
              autoFocus
              required
              minLength={4}
              autoComplete="off"
              spellCheck={false}
              maxLength={32}
              placeholder="PROMO-2026"
              className="font-mono tracking-wider uppercase"
            />
            <ErrorBanner error={error} />
          </div>
        </DialogShell>
      </Dialog>
    </Dialog.Root>
  )
}
