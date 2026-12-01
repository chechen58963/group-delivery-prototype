import type { OrderPerson, OrderState } from './DeliveryLifecycle'

export const PAYMENT_REMINDER_DELAY = 60

export function paymentWaitSeconds(paidAt: string | null | undefined, now: number) {
  const start = Date.parse(paidAt ?? '')
  return Number.isFinite(start) ? Math.max(0, Math.floor((now - start) / 1000)) : 0
}

export function paymentWaitLabel(seconds: number) {
  return seconds < 60 ? `${seconds}초` : `${Math.floor(seconds / 60)}분 ${seconds % 60}초`
}

type RefundPerson = Pick<OrderPerson, 'platform_paid_at' | 'platform_refunded_at' | 'platform_refund_amount'>
export function checkoutRefundNotice(state: Pick<OrderState, 'phase' | 'checkout_mode'> | null | undefined, person: RefundPerson | null | undefined, participating = true) {
  if (state?.checkout_mode !== 'platform' || !person?.platform_refunded_at) return null
  const refundedAt = Date.parse(person.platform_refunded_at)
  if (!Number.isFinite(refundedAt)) return null
  const paidAt = Date.parse(person.platform_paid_at ?? '')
  if (Number.isFinite(paidAt) && paidAt >= refundedAt) return null
  return {
    cancelled: state.phase === 'cancelled' || !participating,
    previous: person.platform_refund_amount && person.platform_refund_amount > 0 ? person.platform_refund_amount : null,
    recalculated: participating && state.phase === 'payment',
  }
}

export function platformRefundChanged(before: {platform_refunded_at?: string | null; refunded_amount?: number} | undefined, after: {platform_refunded_at?: string | null; refunded_amount: number}) {
  return !!before && !!after.platform_refunded_at &&
    before.platform_refunded_at !== after.platform_refunded_at &&
    typeof before.refunded_amount === 'number' && after.refunded_amount > before.refunded_amount
}

export function platformRefundRecord(person: RefundPerson & Pick<OrderPerson,'refunded_amount'>) {
  const refundedAt=Date.parse(person.platform_refunded_at??'')
  if(person.refunded_amount<=0||!Number.isFinite(refundedAt))return null
  const paidAt=Date.parse(person.platform_paid_at??'')
  return {
    at:person.platform_refunded_at!,
    historical:Number.isFinite(paidAt)&&paidAt>=refundedAt,
    amount:person.platform_refund_amount&&person.platform_refund_amount>0?person.platform_refund_amount:null,
  }
}
