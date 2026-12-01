import { nearestOrderBranch } from './orderBranch'

export type StoreQuote = {
  status: 'estimated' | 'quoted' | 'locked'
  branch_name: string | null
  branch_lat: number | null
  branch_lng: number | null
  distance_m: number | null
  min_order: number
  delivery_fee: number
  base_fee: number
  distance_fee: number
  quoted_at?: string | null
  locked_at?: string | null
}
type StoreTerms = { menu_key: string; goal_amount: number; delivery_base_fee?: number | null }
type Point = { lat: number; lng: number }
const amount = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 1000000

export function storeBaseFee(store: Pick<StoreTerms, 'menu_key' | 'delivery_base_fee'>) {
  return amount(store.delivery_base_fee) ? store.delivery_base_fee! : store.menu_key === 'coffee' ? 2500 : 3000
}
export function storeMinimum(store: Pick<StoreTerms, 'goal_amount'>) {
  return amount(store.goal_amount) && store.goal_amount > 0 ? store.goal_amount : 0
}
export function readStoreQuote(value: unknown): StoreQuote | null {
  if (!value || typeof value !== 'object') return null
  const q = value as StoreQuote
  if (!['estimated', 'quoted', 'locked'].includes(q.status) || !amount(q.min_order) || q.min_order <= 0
    || !amount(q.delivery_fee) || !amount(q.base_fee) || !amount(q.distance_fee) || q.delivery_fee !== q.base_fee + q.distance_fee) return null
  if (q.status !== 'estimated' && (typeof q.branch_name !== 'string' || !q.branch_name.trim()
    || !Number.isFinite(q.branch_lat) || !Number.isFinite(q.branch_lng) || q.branch_lat == null || q.branch_lng == null
    || Math.abs(q.branch_lat) > 90 || Math.abs(q.branch_lng) > 180
    || !Number.isInteger(q.distance_m) || q.distance_m == null || q.distance_m < 0 || q.distance_m > 5000)) return null
  return q
}
export function estimatedStoreQuote(restaurant: string, store: StoreTerms, point?: Point | null): StoreQuote {
  const branch = nearestOrderBranch(restaurant, point), base = storeBaseFee(store)
  const extra = branch ? Math.max(0, Math.ceil((branch.distance - 1000) / 1000)) * 500 : 0
  return { status: branch ? 'quoted' : 'estimated', branch_name: branch?.name ?? null,
    branch_lat: branch?.lat ?? null, branch_lng: branch?.lng ?? null, distance_m: branch?.distance ?? null,
    min_order: storeMinimum(store), delivery_fee: base + extra, base_fee: base, distance_fee: extra }
}
// A state refresh includes the quote immediately, before the background listing refresh completes.
export function withStorePricing<T extends { min_order: number; delivery_fee: number; pricing_source?: string }>(post: T, state: { store_quote?: unknown } | null | undefined): T {
  const quote = post.pricing_source === 'store' ? readStoreQuote(state?.store_quote) : null
  return quote ? { ...post, min_order: quote.min_order, delivery_fee: quote.delivery_fee } : post
}
