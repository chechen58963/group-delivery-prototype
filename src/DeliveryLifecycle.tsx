import {withStorePricing,type StoreQuote} from './storePricing'
import {readyAt} from './orderTiming'
import {platformRefundChanged} from './checkoutFeedback'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { orderChangeNotice } from './orderChangeNotice'
import { supabase } from './supabase'
import { useSharedDelivery } from './SharedDelivery'
import { readAccountHistory, saveAccountHistory } from './sharedHistory'
import {orderActionRequest} from './orderActionRequest'

export type OrderPhase='menu'|'payment'|'ordered'|'delivering'|'arrived'|'completed'|'cancelled'
export type OrderState={store_quote?:StoreQuote|null;platform_delivery_managed?:boolean;platform_arrived_at?:string|null;pickup_ready_at?:string|null;meeting_required?:boolean;meeting_revision?:string;meeting_votes?:Record<string,string>;checkout_mode?:'leader_transfer'|'platform';platform_submitted_at?:string|null;platform_accepted_at?:string|null;planned_order_at?:string|null;delivery_eta_start?:string|null;delivery_eta_end?:string|null;post_id:string;phase:OrderPhase;meeting:string;meeting_time:string|null;meeting_lat:number|null;meeting_lng:number|null;bank:string;account:string;holder:string;leader_ready:boolean;coupon_funding?:'platform'|'leader';nearby_requester:string|null;nearby_address:string|null;nearby_agreed:boolean;arrived_at:string|null;updated_at:string;pickup_mode?:'meet'|'contactless';pickup_proposer?:string|null;pickup_agreed_by?:string[];pickup_note?:string;pickup_dropped_at?:string|null}
export type OrderPerson={location_auto_share?:boolean;platform_refund_amount?:number;platform_paid_at?:string|null;platform_payment_method?:string|null;platform_refunded_at?:string|null;pickup_notice_seen_at?:string|null;post_id:string;user_id:string;food_total:number;fee:number;coupon_discount:number;claimed_amount:number;confirmed_amount:number;refunded_amount:number;refund_due:number;refund_sent:boolean;transfer_review_pending?:boolean;received_at:string|null;late_reported:boolean;late_ack:boolean;latitude:number|null;longitude:number|null}
type PersonNoticeSnapshot=Pick<OrderPerson,'post_id'|'user_id'|'claimed_amount'|'confirmed_amount'|'received_at'|'refunded_amount'|'platform_refunded_at'>
const personNoticeSnapshot=(p:PersonNoticeSnapshot):PersonNoticeSnapshot=>({post_id:p.post_id,user_id:p.user_id,claimed_amount:p.claimed_amount,confirmed_amount:p.confirmed_amount,received_at:p.received_at,refunded_amount:p.refunded_amount,platform_refunded_at:p.platform_refunded_at})
export type Reputation={user_id:string;rating:number|null;review_count:number;trades:number}
export type OrderReview={id:string;post_id:string;reviewer_id:string;subject_id:string;stars:number;comment:string;created_at:string}
export type OrderReport={id:string;post_id:string;reporter_id:string;subject_id:string;reason:string;detail:string;status:'pending'|'confirmed'|'dismissed';resolution:string|null}
export const phaseLabel:Record<OrderPhase,string>={menu:'메뉴 결정',payment:'결제 대기',ordered:'주문 완료',delivering:'배달 중',arrived:'수령 확인',completed:'거래 완료',cancelled:'취소·환불'}
export const orderDue=(p:OrderPerson)=>p.food_total+p.fee-p.coupon_discount
export const remainingTransfer=(p:OrderPerson)=>Math.max(0,orderDue(p)-p.confirmed_amount+p.refunded_amount)
export const distanceM=(a:{lat:number;lng:number},b:{lat:number;lng:number})=>{
  const rad=(n:number)=>n*Math.PI/180
  const v=Math.sin(rad(b.lat-a.lat)/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(rad(b.lng-a.lng)/2)**2
  return 12742000*Math.asin(Math.sqrt(Math.min(1,Math.max(0,v))))
}
export function midpoint(points:{lat:number;lng:number}[]){
  if(!points.length)return null
  return {lat:points.reduce((v,p)=>v+p.lat,0)/points.length,lng:points.reduce((v,p)=>v+p.lng,0)/points.length}
}
function useLifecycleState(){
  const s=useSharedDelivery(),uid=s.session?.user.id
  const [states,setStates]=useState<OrderState[]>([]),[people,setPeople]=useState<OrderPerson[]>([])
  const [reviews,setReviews]=useState<OrderReview[]>([]),[reports,setReports]=useState<OrderReport[]>([]),[reputations,setReputations]=useState<Reputation[]>([])
  const [available,setAvailable]=useState(false),[error,setError]=useState(''),[loadError,setLoadError]=useState(''),[busy,setBusy]=useState(false)
  const pending=useRef(false),revision=useRef(0),currentUid=useRef(uid);currentUid.current=uid
  const seenStates=useRef(new Map<string,OrderState>()),postsRef=useRef(s.rawPosts);postsRef.current=s.rawPosts
  const seenPeople=useRef<PersonNoticeSnapshot[]|null>(null)
  useEffect(()=>{
    setStates([]);setPeople([]);setReviews([]);setReports([]);setReputations([]);setAvailable(false);setError('');setLoadError('')
    const previous=uid?readAccountHistory<unknown>(uid,'order-states',[]):[]
    seenStates.current=new Map((Array.isArray(previous)?previous:[]).filter((v):v is OrderState=>!!v&&typeof v.post_id==='string'&&typeof v.phase==='string'&&v.phase in phaseLabel).map(v=>[v.post_id,v]))
    const previousPeople=uid?readAccountHistory<unknown>(uid,'order-people',null):null
    seenPeople.current=Array.isArray(previousPeople)?previousPeople.filter((p):p is PersonNoticeSnapshot=>!!p&&typeof p.post_id==='string'&&typeof p.user_id==='string'&&typeof p.confirmed_amount==='number'&&typeof p.claimed_amount==='number').map(personNoticeSnapshot):null
    if(!uid||!s.allowed)return
    let alive=true,running=false
    const load=async()=>{
      if(running||pending.current)return;running=true;const generation=revision.current
      try{
        const r=await Promise.all([supabase.from('gd_order_states').select('*'),supabase.from('gd_order_people').select('*'),supabase.from('gd_reviews').select('*').order('created_at',{ascending:false}),supabase.from('gd_reports').select('*'),supabase.rpc('gd_reputation')])
        for(const v of r)if(v.error)throw v.error
        if(!alive||pending.current||generation!==revision.current)return
        const next=r[0].data as OrderState[]
        for(const value of next){
          const post=postsRef.current.find(p=>p.id===value.post_id);if(!post)continue
          const before=seenStates.current.get(value.post_id),text=orderChangeNotice(before,value,uid)
          if(text)s.addNotification(post,text,text.includes('도착 예상')?'delivery':text.includes('수령 준비')||text.includes('음식을 놓았어요')?'receipt':'menu',`meeting:${value.updated_at}:${text}`)
          if(before&&value.checkout_mode==='platform'&&!before.platform_accepted_at&&value.platform_accepted_at)s.addNotification(post,'가게에서 주문을 접수했어요. 음식 준비를 시작해요.','delivery',`accepted:${value.platform_accepted_at}`)
          if(before&&before.phase!==value.phase){
            const target=value.phase==='completed'?'complete':value.phase==='cancelled'||value.phase==='payment'?'payment':value.phase==='arrived'?'receipt':value.phase==='ordered'||value.phase==='delivering'?'delivery':'menu'
            s.addNotification(post,value.phase==='arrived'?(value.platform_delivery_managed&&!readyAt(value)?'배프에서 배달 도착을 확인했어요. 리더가 수령을 준비하고 있어요.':value.pickup_mode==='contactless'?'음식이 도착했어요. 리더의 음식 놓기 안내를 기다려 주세요.':'음식이 도착해 수령할 수 있어요. 장소를 확인해 주세요.'):value.checkout_mode==='platform'&&value.phase==='ordered'?'모두 결제를 마쳤어요. 가게에 주문을 전달하고 있어요.':`주문 상태가 ‘${phaseLabel[value.phase]}’로 바뀌었어요.`,target,`phase:${value.updated_at}:${value.phase}`)
          }
          seenStates.current.set(value.post_id,value)
        }
        saveAccountHistory(uid,'order-states',[...seenStates.current.values()].slice(-300))
        const nextPeople=r[1].data as OrderPerson[]
        if(seenPeople.current)for(const person of nextPeople){
          const before=seenPeople.current.find(p=>p.post_id===person.post_id&&p.user_id===person.user_id),post=postsRef.current.find(p=>p.id===person.post_id)
          if(!before||!post)continue
          if(person.user_id===uid&&next.find(v=>v.post_id===post.id)?.checkout_mode==='platform'&&platformRefundChanged(before,person))s.addNotification(post,next.find(v=>v.post_id===post.id)?.phase==='cancelled'?'주문이 취소되어 기존 결제 금액을 환불했어요.':'참가 인원이 바뀌어 기존 결제를 환불했어요. 취소·환불 내역을 확인해 주세요.','payment',`refund:${uid}:${person.platform_refunded_at}`)
          if(person.user_id===uid&&person.confirmed_amount>before.confirmed_amount)s.addNotification(post,next.find(v=>v.post_id===post.id)?.checkout_mode==='platform'?'내 결제가 완료됐어요. 모두 결제하면 가게에 주문을 전달해요.':'리더가 내 입금을 확인했어요. 주문 진행을 확인해 주세요.','payment',`confirmed:${uid}:${person.confirmed_amount}:${Date.now()}`)
          if(post.owner_id===uid&&person.user_id!==uid&&person.claimed_amount>before.claimed_amount)s.addNotification(post,next.find(v=>v.post_id===post.id)?.checkout_mode==='platform'?`${s.nickname(person.user_id)}님이 결제를 마쳤어요.`:`${s.nickname(person.user_id)}님이 송금을 표시했어요. 계좌의 입금을 확인해 주세요.`,'payment',`claimed:${person.user_id}:${person.claimed_amount}:${Date.now()}`)
          if(person.user_id!==uid&&!before.received_at&&person.received_at)s.addNotification(post,`${s.nickname(person.user_id)}님이 음식 수령을 확인했어요.`,'receipt',`received:${person.user_id}:${person.received_at}`)
        }
        seenPeople.current=nextPeople.map(personNoticeSnapshot);saveAccountHistory(uid,'order-people',seenPeople.current.slice(-1000))
        setStates(next);setPeople(r[1].data as OrderPerson[]);setReviews(r[2].data as OrderReview[]);setReports(r[3].data as OrderReport[]);setReputations(r[4].data as Reputation[]);setAvailable(true);setLoadError('')
      }catch(e){if(alive&&generation===revision.current){setAvailable(false);setLoadError(['PGRST202','PGRST205','42P01'].includes((e as {code?:string}).code??'')?'복원한 기능을 이용하려면 공유 저장소 업데이트가 필요해요.':(e as {message?:string}).message??'진행 상태를 불러오지 못했어요.')}}finally{running=false}
    }
    void load();const timer=setInterval(()=>{if(!document.hidden)void load()},3000)
    window.addEventListener('shared-delivery-refresh',load);window.addEventListener('focus',load)
    return()=>{alive=false;clearInterval(timer);window.removeEventListener('shared-delivery-refresh',load);window.removeEventListener('focus',load)}
  },[uid,s.allowed])
  const selectedId=s.selectedRaw?.id??s.tx?.post.sharedId
  const state=states.find(v=>v.post_id===selectedId)
  const rawPost=s.rawPosts.find(v=>v.id===selectedId)
  const post=rawPost?withStorePricing(rawPost,state):undefined
  const orderPeople=people.filter(v=>v.post_id===selectedId)
  const mine=orderPeople.find(v=>v.user_id===uid)
  const owner=post?.owner_id===uid
  const members=s.members.filter(v=>v.post_id===selectedId&&v.status==='accepted')
  useEffect(()=>{
    if(!available||!selectedId||state||!members.some(m=>m.user_id===uid))return
    let alive=true
    void supabase.rpc('gd_order_action',{p_action:'initialize',p_post:selectedId,p_data:{}}).then(r=>{if(alive&&!r.error)window.dispatchEvent(new Event('shared-delivery-refresh'))})
    return()=>{alive=false}
  },[available,selectedId,!!state,members.some(m=>m.user_id===uid)])
  const act=async(action:string,data:Record<string,unknown>={},postId=selectedId)=>{
    if(pending.current||!uid||!postId)return false
    if(!available){setError('공유 저장소 업데이트 후 이용할 수 있어요.');return false}
    pending.current=true;setBusy(true);setError('')
    try{
      const request=orderActionRequest(action,postId,data)
      const r=await supabase.rpc(request.name,request.args);if(r.error)throw r.error
      if(currentUid.current!==uid)return false
      revision.current++
      const [updated,updatedPeople]=await Promise.all([supabase.from('gd_order_states').select('*').eq('post_id',postId).maybeSingle(),supabase.from('gd_order_people').select('*').eq('post_id',postId)])
      if(currentUid.current!==uid)return false
      if(updated.data){seenStates.current.set(postId,updated.data as OrderState);saveAccountHistory(uid,'order-states',[...seenStates.current.values()].slice(-300))}
      if(updated.data)setStates(values=>[...values.filter(v=>v.post_id!==postId),updated.data as OrderState])
      if(updatedPeople.data)setPeople(values=>[...values.filter(v=>v.post_id!==postId),...updatedPeople.data as OrderPerson[]])
      if(updatedPeople.data){seenPeople.current=[...(seenPeople.current??[]).filter(v=>v.post_id!==postId),...(updatedPeople.data as OrderPerson[]).map(personNoticeSnapshot)];saveAccountHistory(uid,'order-people',seenPeople.current.slice(-1000))}
      if(action==='review'){
        const [r,rep]=await Promise.all([supabase.from('gd_reviews').select('*').order('created_at',{ascending:false}),supabase.rpc('gd_reputation')])
        if(currentUid.current===uid){if(r.data)setReviews(r.data as OrderReview[]);if(rep.data)setReputations(rep.data as Reputation[])}
      }
      if(action==='report'){
        const r=await supabase.from('gd_reports').select('*');if(currentUid.current===uid&&r.data)setReports(r.data as OrderReport[])
      }
      window.dispatchEvent(new Event('shared-delivery-refresh'));window.dispatchEvent(new Event('menu-discovery-refresh'))
      return true
    }catch(e){if(currentUid.current===uid)setError(action.startsWith('platform-')&&(e as {code?:string}).code==='PGRST202'?'앱 내 결제를 이용하려면 주문 전달 업데이트가 필요해요.':action.startsWith('pickup-')&&(e as {code?:string}).code==='PGRST202'?'수령 방식 설정을 불러오지 못했어요. 잠시 후 새로고침해 주세요.':action==='room-time'&&(e as {code?:string}).code==='PGRST202'?'방 시간 변경을 사용하려면 DB 업데이트가 필요해요.':(e as {code?:string}).code==='23505'?'이미 저장한 평가 또는 신고예요.':(e as {message?:string}).message??'저장하지 못했어요.');return false}finally{pending.current=false;setBusy(false)}
  }
  const reputation=(id:string)=>reputations.find(v=>v.user_id===id)
  const myReputation=uid?reputation(uid):undefined
  const couponEligible=!!myReputation&&Number(myReputation.rating)>=4.8&&Number(myReputation.trades)>=5&&!people.some(p=>p.user_id===uid&&p.coupon_discount>0&&states.find(v=>v.post_id===p.post_id)?.phase!=='cancelled')
  const consistencyReady=available&&people.some(p=>Object.prototype.hasOwnProperty.call(p,'transfer_review_pending'))
  return {consistencyReady,uid,states,people,reviews,reports,reputations,available,error:error||loadError,setError,busy,act,state,post,orderPeople,mine,owner,members,reputation,myReputation,couponEligible,selectedId}
}
type Lifecycle=ReturnType<typeof useLifecycleState>
const Context=createContext<Lifecycle|null>(null)
export function DeliveryLifecycleProvider({children}:{children:ReactNode}){const value=useLifecycleState();return <Context.Provider value={value}>{children}</Context.Provider>}
export function useDeliveryLifecycle(){const value=useContext(Context);if(!value)throw new Error('DeliveryLifecycleProvider required');return value}
