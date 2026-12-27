import { Badge, Dialog, Text } from '@cloudflare/kumo'
import { useI18n } from '../i18n'
import { DIALOG_FIT, DialogShell } from './ui'

const SHOWN = 6
const ModelChip = ({ slug }: { slug: string }) => <Badge variant="outline"><span className="font-mono">{slug}</span></Badge>

/** A package's models: first few chips plus "+N more" opening the full list. */
export function ModelChips({ name, models }: { name: string; models: string[] }) {
  const { t } = useI18n()
  const hidden = models.length - SHOWN
  return (
    <div className="flex flex-wrap gap-1">
      {models.slice(0, SHOWN).map((m) => <ModelChip key={m} slug={m} />)}
      {hidden > 0 && (
        <Dialog.Root>
          <Dialog.Trigger
            render={(p) => (
              <button {...p} type="button" className="rounded-full px-2 text-xs font-medium text-kumo-link hover:underline">
                {t('freequota.moreModels', { n: hidden })}
              </button>
            )}
          />
          <Dialog className={DIALOG_FIT} size="sm">
            <DialogShell title={name}>
              <div className="space-y-3">
                <Text variant="secondary" size="sm">{t('freequota.modelsTitle', { n: models.length })}</Text>
                <div className="flex flex-wrap gap-1">{models.map((m) => <ModelChip key={m} slug={m} />)}</div>
              </div>
            </DialogShell>
          </Dialog>
        </Dialog.Root>
      )}
    </div>
  )
}
