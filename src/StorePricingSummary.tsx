import { money } from './MenuDiscoveryContext'
import { estimatedStoreQuote, readStoreQuote, type StoreQuote } from './storePricing'
import './store-pricing.css'

type Props = {
  restaurant: string
  post: { min_order: number; delivery_fee: number; pricing_source?: string }
  state?: { store_quote?: StoreQuote | null } | null
  store?: { menu_key: string; goal_amount: number; delivery_base_fee?: number | null }
  point?: { lat: number; lng: number } | null
  preview?: boolean
}
export default function StorePricingSummary({ restaurant, post, state, store, point, preview = false }: Props) {
  if (post.pricing_source !== 'store') return null
  const saved = readStoreQuote(state?.store_quote)
  const quote = !preview && saved ? saved : store ? estimatedStoreQuote(restaurant, store, point) : saved
  const locked = quote?.status === 'locked'
  return <section className="store-pricing-summary" aria-label={locked ? '확정된 가게 주문 조건' : '가게 기준 주문 조건'}>
    <div className="store-pricing-heading"><h3>{locked ? '확정된 주문 조건' : '가게 기준 주문 조건'}</h3><span>{locked ? '금액 확정' : preview ? '이 장소 기준 예상' : '자동 반영'}</span></div>
    <dl><dt>최소주문금액</dt><dd>{money(quote?.min_order ?? post.min_order)}</dd><dt>{locked ? '총 배달비' : '예상 총 배달비'}</dt><dd>{money(quote?.delivery_fee ?? post.delivery_fee)}</dd></dl>
    {quote?.branch_name ? <><p className="store-pricing-branch"><b>{quote.branch_name}</b><span>수령 장소에서 직선 약 {quote.distance_m?.toLocaleString('ko-KR')}m</span></p><p>기본 배달비 {money(quote.base_fee)}{quote.distance_fee > 0 ? ` + 거리 추가 ${money(quote.distance_fee)}` : ' · 거리 추가요금 없음'}</p></> : <p>수령 장소의 지도 위치가 정해지면 가까운 주문 지점과 배달비를 확인해요.</p>}
    <small>{locked ? '장소 단계에서 확인한 지점과 배달비예요. 아래 내 부담액을 확인하고 결제해 주세요.' : '최소주문금액은 가게 기준이에요. 배달비는 주문 지점과 수령 장소에 따라 계산하며, 결제 단계로 넘어갈 때 확정해요.'}</small>
  </section>
}
