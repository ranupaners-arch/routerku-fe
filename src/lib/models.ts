import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { api, type MyModelDiscount, type PublicModel } from './api'
import { useAuth } from './auth'

/** `price` less `pct` percent (display only; billing rounds the same way). */
const less = (price: number, pct: number) => Math.round((price * (100 - pct)) / 100)

/**
 * The model priced for a user with an admin-given discount, the way the
 * gateway bills it: every variant of a price (normal, off-peak, long) loses
 * its own part's percent; cache prices that follow the input price are
 * written out first, so the input discount never reaches cached tokens.
 */
export function withDiscount(m: PublicModel, d: MyModelDiscount): PublicModel {
  const input = d.input_discount_pct, cache = d.cache_discount_pct, output = d.output_discount_pct
  if (m.is_free || (input <= 0 && cache <= 0 && output <= 0)) return m
  const opt = (v: number | null | undefined, pct: number) => (v == null ? v : less(v, pct))
  const write = (p: number) => Math.floor((p * 5) / 4)
  const read = m.cache_read_price_nano ?? m.prompt_price_nano
  const readOff = m.cache_read_price_nano == null ? m.offpeak_cache_read_price_nano ?? m.offpeak_prompt_price_nano : m.offpeak_cache_read_price_nano
  const readLong = m.cache_read_price_nano == null ? m.long_cache_read_price_nano ?? m.long_prompt_price_nano : m.long_cache_read_price_nano
  const own = m.cache_write_price_nano != null
  const wr = m.cache_write_price_nano ?? write(m.prompt_price_nano)
  const wrOff = own ? m.offpeak_cache_write_price_nano : m.offpeak_cache_write_price_nano ?? (m.offpeak_prompt_price_nano == null ? m.offpeak_prompt_price_nano : write(m.offpeak_prompt_price_nano))
  const wrLong = own ? m.long_cache_write_price_nano : m.long_cache_write_price_nano ?? (m.long_prompt_price_nano == null ? m.long_prompt_price_nano : write(m.long_prompt_price_nano))
  return {
    ...m,
    prompt_price_nano: less(m.prompt_price_nano, input),
    offpeak_prompt_price_nano: opt(m.offpeak_prompt_price_nano, input),
    long_prompt_price_nano: opt(m.long_prompt_price_nano, input),
    completion_price_nano: less(m.completion_price_nano, output),
    offpeak_completion_price_nano: opt(m.offpeak_completion_price_nano, output),
    long_completion_price_nano: opt(m.long_completion_price_nano, output),
    cache_read_price_nano: less(read, cache),
    offpeak_cache_read_price_nano: opt(readOff, cache),
    long_cache_read_price_nano: opt(readLong, cache),
    cache_write_price_nano: less(wr, cache),
    offpeak_cache_write_price_nano: opt(wrOff, cache),
    long_cache_write_price_nano: opt(wrLong, cache),
    user_discount: { input, cache, output },
    public_price: { input: m.prompt_price_nano, cache: read, output: m.completion_price_nano },
  }
}

/** The model catalog, priced for the signed-in user when an admin gave them discounts. */
export function useModels() {
  const { me } = useAuth()
  const models = useQuery({ queryKey: ['models'], queryFn: ({ signal }) => api<PublicModel[]>('/models', { signal }) })
  const discounts = useQuery({
    queryKey: ['model-discounts', me?.id],
    queryFn: ({ signal }) => api<MyModelDiscount[]>('/models/discounts', { signal }),
    enabled: !!me,
    staleTime: 60_000,
  })
  const data = useMemo(() => {
    const list = discounts.data
    if (!models.data || !list?.length) return models.data
    const bySlug = new Map(list.map((d) => [d.slug, d]))
    return models.data.map((m) => (bySlug.has(m.slug) ? withDiscount(m, bySlug.get(m.slug)!) : m))
  }, [models.data, discounts.data])
  return { ...models, data }
}

