import StorePricingSummary from './StorePricingSummary'
import OrderBranchNotice from './OrderBranchNotice'
import {meetingBranchPoint} from './orderBranch'
import { useEffect, useRef, useState } from 'react'
import { useDeliveryLifecycle, orderDue } from './DeliveryLifecycle'
import { useSharedDelivery } from './SharedDelivery'
import { money, useMenuDiscovery } from './MenuDiscoveryContext'
import { displayStoreName } from './storeNames'
import { platformPaid } from './platformCheckout'
import CancelOrderControl from './CancelOrderControl'
import { OrderGuide } from './OrderGuide'
import { Modal } from './ui/Modal'
import Icon from './ui/Icon'
import type { Screen } from './navigationTypes'
import './platform-checkout.css'
import CheckoutChangeNotice from './CheckoutChangeNotice'
import { supabase } from './supabase'
import { useNow } from './useNow'
import { PAYMENT_REMINDER_DELAY, paymentWaitLabel, paymentWaitSeconds, platformRefundRecord } from './checkoutFeedback'

export default function PlatformPayment({ pop, push }: { pop: () => void; push: (screen: Screen) => void }) {
  const o = useDeliveryLifecycle(), s = useSharedDelivery(), d = useMenuDiscovery()
  const [checkout, setCheckout] = useState<{ amount: number; method: 'easy' | 'card' } | null>(null)
  const submitting = useRef(false)
  const now = useNow()
  const reminderKey = `${o.selectedId}:${o.uid}:${o.mine?.platform_paid_at ?? ''}`
  const reminderScope = `${reminderKey}:${o.state?.phase ?? ''}`
  const latestReminderScope = useRef(reminderScope); latestReminderScope.current = reminderScope
  const [reminder, setReminder] = useState<{key: string; ready: boolean; sentAt: string | null; error: string}>({key: '', ready: false, sentAt: null, error: ''})
  const [reminding, setReminding] = useState(false)
  const remindingLock = useRef<{scope: string} | null>(null)
  useEffect(() => {
    let alive = true
    remindingLock.current = null
    setReminding(false)
    setReminder({key: reminderKey, ready: false, sentAt: null, error: ''})
    if (o.selectedId && o.uid && o.mine?.platform_paid_at && o.state?.phase === 'payment') {
      const postId = o.selectedId, uid = o.uid, paidAt = o.mine.platform_paid_at
      void (async () => {
        try {
          const result = await supabase.from('gd_checkout_reminders').select('reminded_at').eq('post_id', postId).eq('user_id', uid).eq('paid_at', paidAt).maybeSingle()
          if (alive && latestReminderScope.current === reminderScope) setReminder({key: reminderKey, ready: !result.error, sentAt: result.data?.reminded_at ?? null, error: result.error ? '확인 요청 기능을 불러오지 못했어요. 채팅에서 이야기해 주세요.' : ''})
        } catch {
          if (alive && latestReminderScope.current === reminderScope) setReminder({key: reminderKey, ready: false, sentAt: null, error: '확인 요청 기능을 불러오지 못했어요. 채팅에서 이야기해 주세요.'})
        }
      })()
    }
    return () => { alive = false; remindingLock.current = null }
  }, [reminderScope])
  if (!o.state || !o.post) return null
  const state = o.state, mine = o.mine
  const people = o.orderPeople.filter(p => o.members.some(m => m.user_id === p.user_id))
  const paid = people.filter(platformPaid).length
  const ownPaid = !!mine && platformPaid(mine)
  const amount = mine ? orderDue(mine) : 0
  const active = o.members.some(m => m.user_id === o.uid && m.active)
  const payable = active && state.phase === 'payment' && !!mine && !ownPaid
  const cancelled = state.phase === 'cancelled' || !active
  const changed = !!checkout && checkout.amount !== amount
  const basket = d.baskets.find(b => b.post_id === o.selectedId && b.user_id === o.uid)
  const unpaid = people.filter(p => !platformPaid(p))
  const refunds=o.orderPeople.filter(p=>o.owner||p.user_id===o.uid).flatMap(person=>{
    const record=platformRefundRecord(person)
    return record?[{person,...record}]:[]
  })
  const refundCard=(refund:typeof refunds[number])=><section className="platform-refund" key={refund.person.user_id}>
    <Icon name="check" size={18}/><div><b>{s.nickname(refund.person.user_id)} · {refund.amount!=null?`${money(refund.amount)} `:''}{refund.historical?'이전 결제 환불':'환불 완료'}</b><p>{new Date(refund.at).toLocaleString('ko-KR',{year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})} · 결제한 수단으로 환불했어요.</p></div>
  </section>
  const waitSeconds = paymentWaitSeconds(mine?.platform_paid_at, now)
  const currentReminder = reminder.key === reminderKey ? reminder : null
  const reminderReason = currentReminder?.sentAt ? '이번 결제의 확인 요청을 보냈어요.'
    : !currentReminder?.ready ? currentReminder?.error || '확인 요청을 준비하고 있어요.'
      : waitSeconds < PAYMENT_REMINDER_DELAY ? `${PAYMENT_REMINDER_DELAY - waitSeconds}초 후 한 번 확인을 요청할 수 있어요.` : ''
  const remind = async () => {
    if (!ownPaid || !active || state.phase !== 'payment' || !unpaid.length || reminderReason || remindingLock.current) return
    const request = {scope: reminderScope}
    remindingLock.current = request; setReminding(true)
    setReminder(v => ({...v, error: ''}))
    try {
      const result = await supabase.rpc('gd_platform_remind', {p_post: o.selectedId})
      if (latestReminderScope.current !== reminderScope || remindingLock.current !== request) return
      if (result.error || typeof result.data !== 'string' || !Number.isFinite(Date.parse(result.data))) setReminder(v => ({...v, error: '요청을 보내지 못했어요. 잠시 후 다시 시도하거나 채팅으로 이야기해 주세요.'}))
      else {
        setReminder({key: reminderKey, ready: true, sentAt: result.data, error: ''})
        window.dispatchEvent(new Event('shared-delivery-refresh'))
      }
    } catch {
      if (latestReminderScope.current === reminderScope && remindingLock.current === request) setReminder(v => ({...v, error: '요청을 보내지 못했어요. 잠시 후 다시 시도하거나 채팅으로 이야기해 주세요.'}))
    } finally {
      if (remindingLock.current === request) {
        remindingLock.current = null
        if (latestReminderScope.current === reminderScope) setReminding(false)
      }
    }
  }
  const pay = async () => {
    if (!checkout || changed || !payable || submitting.current) return
    submitting.current = true
    try {
      if (await o.act('platform-pay', { amount: checkout.amount, method: checkout.method })) setCheckout(null)
    } finally { submitting.current = false }
  }
  return <div className="live-workflow-route">
    <div className="baef-scroll"><div className="baef-page">
      <button className="baef-back" onClick={pop}><Icon name="back" size={18} />뒤로</button>
      <h1 className="baef-page-title">{cancelled ? '취소·환불 내역' : '내 주문 결제'}</h1>
      <p className="baef-muted">{displayStoreName(o.post.restaurant)}</p>
      {!cancelled&&(o.post.pricing_source==='store'?<StorePricingSummary restaurant={o.post.restaurant} post={o.post} state={state}/>:<OrderBranchNotice restaurant={o.post.restaurant} point={meetingBranchPoint(state)} quote={state.store_quote}/>)}
      {o.error && <p role="alert" className="baef-error">{o.error}</p>}
      <CancelOrderControl onCancelled={() => push('orders')} />
      <CheckoutChangeNotice />
      {!cancelled && <>
        <OrderGuide title={ownPaid ? '내 결제를 마쳤어요' : '내 메뉴 금액만 결제해 주세요'} description={ownPaid ? '다른 배프도 결제를 마치면 가게로 주문이 자동 전달돼요.' : '리더도 참가자도 각자 결제해요. 전원이 완료하면 배프가 주문을 모아 가게에 전달해요.'} />
        {mine && <section className="baef-payment-amount">
          <span>{ownPaid ? '결제한 금액' : '내 결제 금액'}</span><strong>{money(amount)}</strong>
          {ownPaid && <p className="platform-paid-label"><Icon name="check" size={16} />결제 완료</p>}
          <div className="baef-bill platform-bill"><p>내 메뉴 <b>{money(mine.food_total)}</b></p><p>내 배달비 <b>{money(mine.fee)}</b></p>{mine.coupon_discount > 0 && <p>배프 지원 쿠폰 <b>−{money(mine.coupon_discount)}</b></p>}</div>
          {basket && <details className="baef-amount-breakdown"><summary>내 주문 메뉴 확인</summary>{basket.items.map((item, i) => <p className="baef-muted" key={i}>{item.name} {item.quantity}개 · {money(item.price * item.quantity)}</p>)}</details>}
        </section>}
        {payable && o.couponEligible && !state.nearby_agreed && !mine?.coupon_discount && <button className="baef-text-action" disabled={o.busy} onClick={() => void o.act('platform-coupon')}>배프 지원 쿠폰 적용 · 최대 1,000원</button>}
        <section className="platform-payment-roster" aria-label="함께 결제하는 배프">
          <div className="baef-section-title"><h2>함께 결제해요</h2><span aria-live="polite">{paid} / {o.members.length}명 완료</span></div>
          <progress aria-label="전체 결제 진행" value={paid} max={Math.max(1, o.members.length)} />
          {people.map(p => <div className="platform-person" key={p.user_id}>
            <span><b>{s.nickname(p.user_id)}{p.user_id === o.uid ? ' (나)' : ''}</b><small>{p.user_id === o.post!.owner_id ? '리더' : '참가자'}</small></span>
            <span><b>{money(orderDue(p))}</b><small className={platformPaid(p) ? 'platform-paid-label' : ''}>{platformPaid(p) ? '결제 완료' : '결제 대기'}</small></span>
          </div>)}
        </section>
        {ownPaid && state.phase === 'payment' && unpaid.length > 0 && <section className="platform-wait-panel" aria-label="다른 배프 결제 대기">
          <b>{unpaid.map(p => s.nickname(p.user_id)).join(', ')}님의 결제를 기다리고 있어요</b>
          <p>내 결제 후 {paymentWaitLabel(waitSeconds)} 지났어요.</p>
          <button className="baef-button secondary" disabled={reminding || !!reminderReason} onClick={() => void remind()}>{reminding ? '요청 중…' : currentReminder?.sentAt ? '결제 확인 요청 보냄' : '결제 확인 요청'}</button>
          {reminderReason && <p className="baef-muted" role="status">{reminderReason}</p>}
          {currentReminder?.ready && currentReminder.error && <p className="baef-error" role="alert">{currentReminder.error}</p>}
          <button className="baef-text-action" onClick={() => push('chat')}>채팅으로 이야기하기 →</button>
          <p className="baef-muted">기다리기 어렵다면 주문 전달 전까지 참가를 취소할 수 있어요.</p>
        </section>}
        <div className="platform-order-note"><Icon name="bag" size={22} /><p>모든 결제가 모이면<br /><b>{displayStoreName(o.post.restaurant)}에 한 번에 주문해요.</b></p></div>
        <p className="baef-muted">가게로 주문이 전달되기 전까지 취소할 수 있어요. 참가 인원이 바뀌면 결제 금액을 돌려드리고 새 금액으로 다시 확인해요.</p>
      </>}
      {refunds.filter(r=>!r.historical).map(refundCard)}
      {refunds.some(r=>r.historical)&&<details className="baef-order-details platform-refund-history"><summary>이전 취소·환불 내역 {refunds.filter(r=>r.historical).length}건</summary>{refunds.filter(r=>r.historical).map(refundCard)}</details>}
      {cancelled && <button className="baef-button secondary" onClick={() => push('orders')}>내 주문으로</button>}
    </div></div>
    {!cancelled && <footer className="live-workflow-footer">
      {payable ? <button className="baef-button" disabled={o.busy} onClick={() => { o.setError(''); setCheckout({ amount, method: 'easy' }) }}>{money(amount)} 결제하기</button>
        : ownPaid ? <div className="platform-waiting" role="status"><Icon name="check" size={20} /><span>내 결제 완료 · 다른 배프의 결제를 기다려요</span></div>
          : <p role="status" className="baef-muted">내 결제 정보를 불러오고 있어요.</p>}
    </footer>}
    {checkout && payable && <Modal title="결제 확인" close={() => { if (!o.busy) setCheckout(null) }} footer={<button className="baef-button" disabled={o.busy || changed} aria-busy={o.busy} onClick={() => void pay()}>{o.busy ? '결제 처리 중…' : `${money(checkout.amount)} 결제 완료하기`}</button>}>
      <p className="platform-checkout-store">{displayStoreName(o.post.restaurant)}</p><strong className="platform-checkout-total">{money(checkout.amount)}</strong>
      {basket && <p className="baef-muted">{basket.items.map(item => `${item.name} ${item.quantity}개`).join(' · ')}</p>}
      <p className="baef-muted">수령 장소 · {state.meeting}</p>
      <fieldset className="platform-methods"><legend>결제 수단</legend>{([{ id: 'easy', name: '간편결제', detail: '빠르고 간편하게 결제' }, { id: 'card', name: '카드 결제', detail: '카드로 내 금액 결제' }] as const).map(m => <label key={m.id} data-selected={checkout.method === m.id}>
        <input type="radio" name="payment-method" value={m.id} checked={checkout.method === m.id} disabled={o.busy} onChange={() => setCheckout({ ...checkout, method: m.id })} /><span><b>{m.name}</b><small>{m.detail}</small></span>
      </label>)}</fieldset>
      <p className="baef-muted">모두 결제하면 주문이 자동 전달돼요. 전달 후에는 일반 취소가 어려워요.</p>
      {changed && <p role="alert" className="baef-error">결제 금액이 바뀌었어요. 창을 닫고 새 금액을 확인해 주세요.</p>}
      {o.error && <p role="alert" className="baef-error">{o.error}</p>}
    </Modal>}
  </div>
}
