import {useDeliveryLifecycle,orderDue,remainingTransfer} from './DeliveryLifecycle'
import {useMenuDiscovery,money} from './MenuDiscoveryContext'
import {useSharedDelivery} from './SharedDelivery'
import {platformPaid,merchantStatus} from './platformCheckout'
import {timingSummary,timeLabel} from './orderTiming'
import type {Screen} from './navigationTypes'
import {Modal} from './ui/Modal'

export default function OrderStageReview({screen,close}:{screen:Screen;close:()=>void}){
  const o=useDeliveryLifecycle(),d=useMenuDiscovery(),s=useSharedDelivery()
  const people=o.orderPeople.filter(p=>o.members.some(m=>m.user_id===p.user_id))
  const platform=o.state?.checkout_mode==='platform'
  const title=screen==='menu'?'주문 메뉴 내역':screen==='meeting'?'수령 장소 내역':screen==='payment'?(platform?'결제 내역':'송금 내역'):screen==='delivery'?'배달 진행 내역':screen==='receipt'?'수령 내역':'거래 내역'
  return <Modal title={title} close={close}>
    <p className="baef-muted">저장된 내역을 확인하는 화면이에요. 현재 주문 진행은 그대로 유지돼요.</p>
    {screen==='menu'&&<>
      {d.baskets.filter(b=>b.post_id===o.selectedId&&o.members.some(m=>m.user_id===b.user_id)).map(b=><section className="baef-profile-section" key={b.user_id}><h3>{s.nickname(b.user_id)}</h3>{b.items.map((item,i)=><p className="platform-receipt-line" key={i}><span>{item.name} {item.quantity}개</span><b>{money(item.price*item.quantity)}</b></p>)}<p>메뉴 합계 <b>{money(b.total)}</b></p></section>)}
      {!d.baskets.some(b=>b.post_id===o.selectedId)&&<p className="baef-muted">저장된 메뉴가 없어요.</p>}
    </>}
    {screen==='meeting'&&<><h3>{o.state?.meeting}</h3><p>참가자와 합의한 수령 장소예요.</p></>}
    {screen==='payment'&&people.map(p=><section className="baef-profile-section" key={p.user_id}>
      <h3>{s.nickname(p.user_id)}</h3><div className="baef-bill"><p>메뉴값 <b>{money(p.food_total)}</b></p><p>배달비 <b>{money(p.fee)}</b></p>{p.coupon_discount>0&&<p>쿠폰 지원 <b>−{money(p.coupon_discount)}</b></p>}<p className="total">내 부담액 <b>{money(orderDue(p))}</b></p></div>
      <p>{platform?(platformPaid(p)?'결제 완료':p.platform_refunded_at?'환불 후 재결제 전':'결제 대기'):remainingTransfer(p)===0?'입금 확인 완료':'입금 확인 전'}</p>
      {platform&&p.platform_paid_at&&<p className="baef-muted">결제 확인 · {timeLabel(p.platform_paid_at)}</p>}
      {p.platform_refunded_at&&<details className="baef-order-details"><summary>이전 환불 내역</summary><p>{p.platform_refund_amount?`${money(p.platform_refund_amount)} · `:''}{timeLabel(p.platform_refunded_at)}</p></details>}
    </section>)}
    {screen==='delivery'&&o.state&&<section className="baef-profile-section"><h3>{platform?merchantStatus(o.state):timingSummary(o.state)}</h3><p>수령 장소 · {o.state.meeting}</p>{o.state.planned_order_at&&<p>주문 예정 · {timeLabel(o.state.planned_order_at)}</p>}{o.state.platform_submitted_at&&<p>주문 전달 · {timeLabel(o.state.platform_submitted_at)}</p>}{o.state.platform_accepted_at&&<p>가게 접수 · {timeLabel(o.state.platform_accepted_at)}</p>}{(o.state.platform_arrived_at||o.state.arrived_at)&&<p>배달 도착 · {timeLabel(o.state.platform_arrived_at||o.state.arrived_at)}</p>}{o.state.pickup_ready_at&&<p>수령 준비 완료 · {timeLabel(o.state.pickup_ready_at)}</p>}</section>}
    {screen==='receipt'&&<><p>수령 장소 · {o.state?.meeting||'저장된 장소 없음'}</p><p>{o.state?.pickup_mode==='contactless'?'비대면 수령':'직접 만나서 받기'}</p>{o.state?.pickup_mode==='contactless'&&<><p>{o.state.pickup_note}</p><p>{o.state.pickup_dropped_at?`음식 놓기 확인 · ${timeLabel(o.state.pickup_dropped_at)}`:'음식 놓기 확인 전'}</p></>}{people.map(p=><section className="baef-profile-section" key={p.user_id}><h3>{s.nickname(p.user_id)}</h3><p>{p.received_at?`수령 완료 · ${timeLabel(p.received_at)}`:p.pickup_notice_seen_at?'안내 확인함 · 수령 전':'안내 미확인 · 수령 전'}</p>{p.pickup_notice_seen_at&&<p className="baef-muted">수령 안내 확인 · {timeLabel(p.pickup_notice_seen_at)}</p>}</section>)}</>}
  </Modal>
}
