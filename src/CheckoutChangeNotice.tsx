import { useDeliveryLifecycle, orderDue } from './DeliveryLifecycle'
import { money } from './MenuDiscoveryContext'
import { checkoutRefundNotice } from './checkoutFeedback'

export default function CheckoutChangeNotice() {
  const o = useDeliveryLifecycle()
  const notice = checkoutRefundNotice(o.state, o.mine, o.members.some(m => m.user_id === o.uid && m.active !== false))
  if (!notice) return null
  return <section className="platform-change-notice" role="status">
    <b>{notice.cancelled ? '취소로 결제 금액을 돌려드렸어요' : '참가 인원이 바뀌어 기존 결제를 환불했어요'}</b>
    {notice.recalculated && o.mine ? <>
      <p>{notice.previous != null ? `이전 결제 ${money(notice.previous)} → 새 결제 ${money(orderDue(o.mine))}` : `새 결제 금액 ${money(orderDue(o.mine))}`}</p>
      <p>새 인원으로 계산한 배달비를 확인하고 다시 결제해 주세요.</p>
    </> : <p>{notice.cancelled ? '결제한 수단으로 환불했어요.' : '모집과 메뉴를 다시 확정하면 새 결제 금액을 안내해요.'}</p>}
  </section>
}
