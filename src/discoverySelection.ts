import type { MatchLocation } from './matchingLocation'
import type { MenuIntent, MenuStore, StoreDraft } from './MenuDiscoveryContext'
import type { OrderWish } from './orderSuggestions'
import { validPublicPickup } from './publicPickup'
import { metersBetween, pickupPlaces } from './userFlow'
import { compareKnownDistance } from './discoveryHelpers'

type DiscoveryPost = { sharedId?: string; restaurant: string; status: string; currentMembers: number; maxMembers: number; leaderName: string }
type Recruitment = { id: string; restaurant: string; status: string; deadline: string; member_count: number; max_members: number; delivery_fee: number; meeting: string; note?: string; pickup_lat?: number | null; pickup_lng?: number | null }

export function storeRecruitments<P extends DiscoveryPost, R extends Recruitment>(posts: P[], rawPosts: R[], store: string, origin: MatchLocation | null | undefined, range: string, sort: string, now = Date.now()) {
  const nearby = range === 'near' && validPublicPickup(origin)
  const choices = posts.flatMap(post => {
    const raw = rawPosts.find(raw => raw.id === post.sharedId)
    if (post.restaurant !== store || post.status !== 'recruiting' || !raw || raw.status !== 'open'
      || !Number.isFinite(Date.parse(raw.deadline)) || Date.parse(raw.deadline) <= now || raw.member_count >= raw.max_members) return []
    const point = raw.pickup_lat != null && raw.pickup_lng != null ? { lat: raw.pickup_lat, lng: raw.pickup_lng } : null
    const distance = validPublicPickup(origin) && validPublicPickup(point) ? metersBetween(origin!, point!) : Infinity
    if (nearby && point && distance > 400) return []
    return [{ post, raw, distance }]
  })
  return sort === 'near' && validPublicPickup(origin) ? choices.sort((a, b) => compareKnownDistance(a.distance, b.distance)) : choices
}

export function pickupNameConfirmed(draft: Pick<StoreDraft, 'meeting' | 'publicPoint' | 'pickupConfirmation'>) {
  return validPublicPickup(draft.publicPoint) && !!draft.meeting.trim() && draft.pickupConfirmation?.name?.trim() === draft.meeting.trim()
    && draft.pickupConfirmation?.lat === draft.publicPoint!.lat && draft.pickupConfirmation?.lng === draft.publicPoint!.lng
}

// Older named-landmark drafts already have a verifiable name-coordinate pair.
// Custom drafts need one explicit confirmation before they can be submitted.
export function restorePickupConfirmation(draft: StoreDraft): StoreDraft {
  if (draft.pickupConfirmation || !validPublicPickup(draft.publicPoint)) return draft
  const known = pickupPlaces.find(place => place.name === draft.meeting.trim() && place.lat === draft.publicPoint!.lat && place.lng === draft.publicPoint!.lng)
  return known ? { ...draft, pickupConfirmation: { name: known.name, lat: known.lat, lng: known.lng } } : draft
}

export function initialOrderWish(stores: MenuStore[], intent: MenuIntent | null | undefined, fromSearch = false, now = Date.now()): OrderWish {
  if (fromSearch) return { store: stores.length === 1 ? stores[0].store_name : '', menu: 0, quantity: 1, flexibility: 'exact', ready: true }
  const store = stores.find(store => store.store_name === intent?.wish_store)
  const menu = store?.menus.find(menu => menu.id === intent?.wish_menu_id)
  return {
    store: store?.store_name ?? '', menu: menu?.id ?? 0, quantity: intent?.wish_quantity ?? 1,
    flexibility: intent?.flexibility ?? 'exact',
    ready: intent ? !!intent.ready_until && Date.parse(intent.ready_until) > now : true,
  }
}

export function selectWishStore(wish: OrderWish, store: string): OrderWish {
  return { ...wish, store, menu: 0 }
}
