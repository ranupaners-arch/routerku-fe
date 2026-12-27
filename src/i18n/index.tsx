import { KumoLocaleProvider } from '@cloudflare/kumo'
import { useCallback, useSyncExternalStore, type ReactNode } from 'react'
import type { Messages } from './id'

export type Lang = 'id' | 'en'
export type MessageKey = keyof Messages

export const LANGS: { value: Lang; label: string }[] = [
  { value: 'id', label: 'Bahasa Indonesia' },
  { value: 'en', label: 'English' },
]
const KEY = 'sumorouter.lang'
const listeners = new Set<() => void>()
const isLang = (v: unknown): v is Lang => v === 'id' || v === 'en'
const browserLang = (): Lang => (navigator.language.toLowerCase().startsWith('id') ? 'id' : 'en')
const headDefault = document.querySelector<HTMLMetaElement>("meta[name='sumorouter:default-language']")?.content

const stored = localStorage.getItem(KEY)
let lang: Lang = isLang(stored) ? stored : isLang(headDefault) ? headDefault : browserLang()
document.documentElement.lang = lang

// Only the active dictionary is downloaded; the other loads on first switch.
const dicts: Partial<Record<Lang, Messages>> = {}
let version = 0
async function loadDict(l: Lang): Promise<Messages> {
  if (!dicts[l]) dicts[l] = l === 'id' ? (await import('./id')).id : (await import('./en')).en
  return dicts[l]
}
/** Loads the active dictionary; awaited in main.tsx before first paint. */
export const initI18n = () => loadDict(lang)
const notify = () => { version++; listeners.forEach((l) => l()) }

export const getLocale = () => (lang === 'id' ? 'id-ID' : 'en-US')

export function setLang(next: Lang) {
  localStorage.setItem(KEY, next)
  if (next === lang && dicts[next]) return
  void loadDict(next).then(() => {
    lang = next
    document.documentElement.lang = next
    notify()
  })
}

/** Site default for visitors who never picked a language; not saved. */
export function applyDefaultLang(def: string | undefined) {
  if (!def || isLang(localStorage.getItem(KEY))) return
  const next = isLang(def) ? def : browserLang()
  if (next === lang) return
  void loadDict(next).then(() => {
    lang = next
    document.documentElement.lang = next
    notify()
  })
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

function interpolate(text: string, vars?: Record<string, string | number>) {
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`))
}

export function useI18n() {
  const current = useSyncExternalStore(subscribe, () => lang)
  useSyncExternalStore(subscribe, () => version)
  const t = useCallback(
    (key: MessageKey, vars?: Record<string, string | number>) => interpolate(dicts[current]?.[key] ?? key, vars),
    [current],
  )
  return { lang: current, setLang, t }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  return (
    <KumoLocaleProvider
      translations={{
        label: { optional: t('common.optional') },
        layerDialog: { close: t('common.close'), cancel: t('common.cancel') },
      }}
    >
      {children}
    </KumoLocaleProvider>
  )
}
