import {readStoreQuote} from './storePricing'
import OrderBranchNotice from './OrderBranchNotice'
import {meetingBranchPoint} from './orderBranch'
import MeetingSelection from './MeetingSelection'
import OriginSharingSettings from './OriginSharingSettings'
import {meetingChoiceView} from './meetingChoice'
import {meetingAgreement,menuStepReady} from './meetingStep'
import {hasMeeting,meetingRecommendations} from './meetingRecommendations'
import CheckoutChangeNotice from './CheckoutChangeNotice'
import PlatformPayment from './PlatformPayment'
import {platformCheckout,platformPaid,merchantStatus} from './platformCheckout'
import {displayStoreName} from './storeNames'
import CancelOrderControl from './CancelOrderControl'
import OrderTimingPanel from './OrderTimingPanel'
import {timingSummary,readyAt,canReportLate,pickupGraceDeadline} from './orderTiming'
import {useNow} from './useNow'
import { lazy, Suspense, useEffect, useId, useState, type FormEvent, type ReactNode } from 'react'
import { useSharedDelivery } from './SharedDelivery'
import { money } from './MenuDiscoveryContext'
import { BasketEditor, SmallIcon } from './MenuDiscovery'
import { distanceM, orderDue, phaseLabel, remainingTransfer, useDeliveryLifecycle } from './DeliveryLifecycle'
import type { Screen } from './navigationTypes'
import type { MapPin } from './LocationMap'
import './order-flow.css'
import { WalkingRewardDetails as WalkingRewardPlan, WalkingRewardWallet } from './WalkingRewards'
import { ButtonHint, SaveFeedback, useSaveFeedback } from './uiFeedback'
import { OrderGuide } from './OrderGuide'
import { orderNextStep } from './orderGuidance'
import { useMenuDiscovery } from './MenuDiscoveryContext'
import PickupTimeField from './PickupTimeField'
import { pickupTimestamp } from './pickupTime'
import MeetingEditor from './MeetingEditor'
import PickupMethod, { pickupAgreed } from './PickupMethod'
import { WalkingRewardReceipt, WalkingReceiptAction, WalkingDepartureAction } from './WalkingRewards'
import Icon from './ui/Icon'
import { Modal } from './ui/Modal'
import OrderStageReview from './OrderStageReview'
import {orderPreparation} from './orderPreparation'
const LocationMap=lazy(()=>import('./LocationMap'))
type Navigate=(screen:Screen)=>void
function InfoDetails({title,summary,children,initiallyOpen=false,id}:{title:string;summary:ReactNode;children:ReactNode;initiallyOpen?:boolean;id?:string}){
  return <details id={id} className="baef-info-details" open={initiallyOpen}><summary><span>{title}</span><small>{summary}</small></summary><div className="baef-info-content">{children}</div></details>
}
function ActionButton({children,onClick,secondary=false,disabled=false,disabledReason=''}:{children:ReactNode;onClick:()=>void;secondary?:boolean;disabled?:boolean;disabledReason?:string}){
  const o=useDeliveryLifecycle()
  const hint=useId()
  return <><button className={`baef-button ${secondary?'secondary':''}`} aria-busy={o.busy} aria-describedby={disabledReason?hint:undefined} disabled={disabled||!!disabledReason||o.busy} onClick={onClick}>{children}</button><ButtonHint id={hint} reason={disabledReason}/></>
}
function Page({title,pop,children,footer}:{title:string;pop:()=>void;children:ReactNode;footer?:ReactNode}){
  const o=useDeliveryLifecycle()
  return <div className="live-workflow-route"><div className="baef-scroll"><div className="baef-page"><button className="baef-back" onClick={pop}><SmallIcon name="back"/>뒤로</button><h1 className="baef-page-title">{title}</h1>{o.post&&<p className="baef-muted">{displayStoreName(o.post.restaurant)}</p>}{o.error&&<p role="alert" className="baef-error">{o.error}</p>}{children}</div></div>{footer&&<footer className="live-workflow-footer">{footer}</footer>}</div>
}
export function OrderProgress({push,currentOnly=false,onReview,currentStage}:{push:Navigate;currentOnly?:boolean;onReview?:Navigate;currentStage?:string}){
  const o=useDeliveryLifecycle(),s=useSharedDelivery(),d=useMenuDiscovery();if(!o.state)return null
  const steps=[{id:'menu',label:'메뉴',route:'menu'},{id:'meeting',label:'장소',route:'meeting'},{id:'payment',label:platformCheckout(o.state,o.orderPeople)||s.isVirtual?.(o.post?.owner_id??'')?'결제':'송금',route:'payment'},{id:'ordered',label:'배달',route:'delivery'},{id:'arrived',label:'수령',route:'receipt'},{id:'completed',label:'완료',route:'complete'}] as const
  const active=currentStage??(o.state.phase==='menu'&&o.state.meeting_required&&menuStepReady(o.selectedId,o.members,d.baskets??[])?'meeting':o.state.phase)
  const index=active==='delivering'?3:steps.findIndex(s=>s.id===active||s.route===active)
  return <nav className="baef-order-progress" aria-label="공동배달 진행 단계">{steps.map((s,i)=><button key={s.id} aria-current={index===i?'step':undefined} disabled={i>index||currentOnly&&!onReview&&i!==index} onClick={()=>onReview?onReview(s.route):push(s.route)}><i className={i<=index?'done':''}/>{s.label}</button>)}</nav>
}
export function OrderWorkspace({pop,push}:{pop:()=>void;push:Navigate}){
  const o=useDeliveryLifecycle(),s=useSharedDelivery(),d=useMenuDiscovery()
  const [editingMenu,setEditingMenu]=useState<string|null>(null)
  const withdrawn=s.members.some(m=>m.post_id===o.selectedId&&m.user_id===o.uid&&m.status==='withdrawn')
  const phase=o.state?.phase??'menu'
  const stage=withdrawn||phase==='cancelled'?'payment':phase==='menu'&&o.state?.meeting_required&&editingMenu!==o.selectedId&&menuStepReady(o.selectedId,o.members,d.baskets??[])?'meeting':phase==='ordered'||phase==='delivering'?'delivery':phase==='arrived'?'receipt':phase==='completed'?'complete':phase
  const key=`${o.selectedId}:${o.uid}:${stage}`
  const [review,setReview]=useState<{key:string;screen:Screen}|null>(null)
  return <><OrderProgress push={push} currentStage={stage} currentOnly onReview={screen=>{if(screen==='menu'&&phase==='menu'&&!withdrawn){setEditingMenu(o.selectedId??null);setReview(null)}else if(screen==='meeting'&&phase==='menu'&&!withdrawn){setEditingMenu(null);setReview(null)}else setReview(screen===stage?null:{key,screen})}}/>{review?.key===key&&<OrderStageReview screen={review.screen} close={()=>setReview(null)}/>}<div className="baef-order-hub-bar"><span>주문 진행 · {o.owner?'리더':'참가자'}</span><button onClick={()=>push('chat')}>채팅 열기</button></div>{stage==='meeting'?<OrderMeeting key={key} pop={pop} push={push}/>:stage==='menu'?<OrderMenu key={key} pop={pop} push={screen=>{if(screen==='meeting')setEditingMenu(null);else push(screen)}}/>:stage==='payment'?<OrderPayment key={key} pop={pop} push={push}/>:stage==='delivery'?<OrderDelivery key={key} pop={pop} push={push}/>:stage==='receipt'?<OrderReceipt key={key} pop={pop} push={push}/>:<OrderComplete key={key} pop={pop} push={push}/>}</>
}
export function OrderChatControls({push}:{push:Navigate}){
  const o=useDeliveryLifecycle(),s=useSharedDelivery(),d=useMenuDiscovery()
  if(o.state?.phase==='menu'&&o.state.meeting_required&&menuStepReady(o.selectedId,o.members,d.baskets))return <button className="chat-tool chat-order-link" onClick={()=>push('meeting')}>장소 추천·수락으로<span aria-hidden="true">→</span></button>
  const next=orderNextStep({role:o.owner?'leader':'participant',application:'accepted',phase:o.state?.phase,platform:platformCheckout(o.state,o.orderPeople),deliveryManaged:!!o.state?.platform_delivery_managed,pickupReady:!!readyAt(o.state),paymentComplete:!!o.mine&&platformPaid(o.mine),reviewsAvailable:o.members.some(m=>m.user_id!==o.uid&&!s.isVirtual?.(m.user_id)),count:o.members.length,virtualLeader:s.isVirtual?.(o.post?.owner_id??'')})
  return <button className="chat-tool chat-order-link" onClick={()=>push(next.route)}>{next.action}<span aria-hidden="true">→</span></button>
}
export function PersonProfile({userId,close}:{userId:string;close:()=>void}){
  const s=useSharedDelivery(),o=useDeliveryLifecycle(),rep=o.reputation(userId)
  const [report,setReport]=useState(false),[sent,setSent]=useState(false)
  const reviews=o.reviews.filter(r=>r.subject_id===userId&&!s.isVirtual?.(r.reviewer_id)&&!s.isVirtual?.(userId))
  const canReport=userId!==o.uid&&o.members.some(m=>m.user_id===userId)&&o.members.some(m=>m.user_id===o.uid)
  return <div className="baef-overlay" role="dialog" aria-modal="true" aria-labelledby="person-heading"><section className="baef-sheet"><div className="baef-sheet-title"><h2 id="person-heading">{s.nickname(userId)}</h2><button aria-label="프로필 닫기" className="baef-icon-button" onClick={close}><SmallIcon name="close"/></button></div><p className="baef-reputation">{rep?.rating!=null?`★ ${rep.rating}`:'아직 별점 없음'} · 공동배달 {rep?.trades??0}회 · 후기 {rep?.review_count??0}개</p>{reviews.map(r=><div className="baef-review" key={r.id}><b>★ {r.stars}</b><p>{r.comment||'별점만 남겼어요.'}</p><small>{new Date(r.created_at).toLocaleDateString('ko-KR')}</small></div>)}{!reviews.length&&<p className="baef-muted">완료한 거래의 후기가 여기에 쌓여요.</p>}
    {canReport&&<button className="baef-text-cancel" onClick={()=>setReport(!report)}>이 참가자 신고</button>}{report&&!sent&&<form className="baef-order-form" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);if(await o.act('report',{user_id:userId,reason:f.get('reason'),detail:f.get('detail')}))setSent(true)}}><label>사유<select name="reason"><option>약속 불이행</option><option>입금·환불 문제</option><option>부적절한 대화</option><option>기타</option></select></label><label>상황 설명<textarea name="detail" maxLength={1000} required/></label><p className="baef-muted">신고는 검토 후 처리돼요. 신고만으로 상대가 정지되지는 않아요.</p><button className="baef-button" disabled={o.busy}>신고 접수</button></form>}{sent&&<p role="status" className="baef-muted">신고를 접수했어요. 내 정보에서 처리 상태를 확인할 수 있어요.</p>}{o.error&&<p className="baef-error" role="alert">{o.error}</p>}
  </section></div>
}
export function OrderParticipants(){
  const o=useDeliveryLifecycle(),s=useSharedDelivery(),[person,setPerson]=useState<string|null>(null)
  return <><InfoDetails title="함께하는 배프" summary={`${o.members.length}명 · 프로필과 평판`}>{o.members.map(m=>{const r=o.reputation(m.user_id);return <button key={m.id} className="baef-person-row" onClick={()=>setPerson(m.user_id)}><span className="baef-avatar">{s.nickname(m.user_id).slice(0,1)}</span><span><b>{s.nickname(m.user_id)}{m.user_id===o.post?.owner_id?' · 리더':''}</b><small>{r?.rating!=null?`★ ${r.rating}`:'첫 거래를 기다려요'} · {r?.trades??0}회</small></span><span>›</span></button>})}</InfoDetails>{person&&<PersonProfile userId={person} close={()=>setPerson(null)}/>}</>
}
export function ApplicantReputation({userId}:{userId:string}){
  const o=useDeliveryLifecycle(),s=useSharedDelivery(),[profile,setProfile]=useState(false)
  const rep=o.reputation(userId)
  const latest=o.reviews.filter(r=>r.subject_id===userId&&r.comment.trim()).sort((a,b)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime())[0]
  return <><div className="baef-applicant-identity"><span className="baef-avatar" aria-hidden="true">{s.nickname(userId).slice(0,1)}</span><b>{s.nickname(userId)}</b></div>{rep?<p className="baef-applicant-reputation">{rep.rating!=null?`★ ${rep.rating}`:'아직 별점 없음'} · 공동배달 {rep.trades}회 · 후기 {rep.review_count}개</p>:<p className="baef-muted" role="status">{o.error?'평판을 불러오지 못했어요.':o.available?'확인할 평판 정보가 없어요.':'평판 불러오는 중…'}</p>}{latest&&<p className="baef-applicant-review"><span>최근 후기</span>{latest.comment}</p>}<button type="button" className="baef-text-action" onClick={()=>setProfile(true)}>프로필·후기 보기 →</button>{profile&&<PersonProfile userId={userId} close={()=>setProfile(false)}/>}</>
}
export function RoomTimeEditor(){
  const o=useDeliveryLifecycle(),s=useSharedDelivery(),feedback=useSaveFeedback()
  let start:string|null=null,end:string|null=null
  try{const meta=JSON.parse(o.post?.note??'{}');start=meta.starts_at??null;end=meta.ends_at??null}catch{/* Older rooms can choose a new time. */}
  const currentTime=o.state?.planned_order_at??start??null
  const [base,setBase]=useState(currentTime)
  const [baseVersion,setBaseVersion]=useState(o.state?.updated_at??null)
  const [basePost,setBasePost]=useState(o.selectedId)
  const dirty=feedback.status==='dirty',conflict=dirty&&base!==currentTime
  useEffect(()=>{if(basePost!==o.selectedId||!dirty){setBase(currentTime);setBaseVersion(o.state?.updated_at??null);setBasePost(o.selectedId);if(basePost!==o.selectedId)feedback.reset()}},[currentTime,o.state?.updated_at,o.selectedId,dirty])
  if(!o.owner||!o.post||o.state?.phase!=='menu')return null
  const duration=start&&end?new Date(end).getTime()-new Date(start).getTime():3600000
  const submit=async(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();if(conflict)return;const f=new FormData(e.currentTarget),time=pickupTimestamp(String(f.get('meeting_day')??''),String(f.get('time')??''));if(!time||new Date(time).getTime()<=Date.now()){o.setError('앞으로의 주문 예정 시간을 골라 주세요.');return}const version=feedback.begin();if(await o.act('order-plan',{start:time,end:new Date(new Date(time).getTime()+(duration>0&&duration<=14400000?duration:3600000)).toISOString(),expected:baseVersion})){feedback.saved(version);s.setNotice('방을 유지하고 주문 예정 시간을 변경했어요. 참가자에게도 변경된 시간이 표시돼요.')}}
  return <InfoDetails title="주문 예정 시간 변경" summary="방·참가자·메뉴·채팅을 유지하고 시간만 수정"><form key={`${o.selectedId}:${base}`} className="baef-order-form" onChange={feedback.change} onSubmit={submit}>{conflict&&<div className="baef-sync-conflict" role="status"><p>주문 예정 시간이 변경됐어요. 최신 시간을 확인해 주세요.</p><button type="button" className="baef-button secondary" onClick={()=>{setBase(currentTime);setBaseVersion(o.state?.updated_at??null);feedback.reset()}}>최신 시간 불러오기</button></div>}<PickupTimeField value={base}/><p className="baef-muted">리더가 주문을 확정하기 전까지 변경할 수 있어요.</p><button className="baef-button secondary" disabled={o.busy||conflict}>{o.busy?'변경 중…':'이 방의 시간 변경'}</button><SaveFeedback status={feedback.status}/></form></InfoDetails>
}
export function MeetingTools({standalone=false,settingsOnly=false}:{standalone?:boolean;settingsOnly?:boolean}={}){
  const o=useDeliveryLifecycle(),s=useSharedDelivery()
  const [address,setAddress]=useState('')
  const feedback=useSaveFeedback()
  const positions=o.orderPeople.filter(p=>p.latitude!=null&&p.longitude!=null&&o.members.some(m=>m.user_id===p.user_id))
  const points=positions.map(p=>({lat:p.latitude!,lng:p.longitude!}))
  const recommendations=meetingRecommendations(points,o.members.length)
  const candidate=recommendations.center
  const feasible=candidate&&points.every(p=>distanceM(p,candidate)<=400)
  const editable=o.state?.phase==='menu'||o.state?.phase==='payment'
  const pins:MapPin[]=positions.map(p=>({id:p.user_id,point:{x:0,y:0},coordinates:{lat:p.latitude!,lng:p.longitude!},label:s.nickname(p.user_id),symbol:p.user_id===o.uid?'나':s.nickname(p.user_id).slice(0,1),kind:p.user_id===o.uid?'me':'person'}))
  if(o.state?.meeting_lat!=null&&o.state.meeting_lng!=null)pins.push({id:'meeting',point:{x:0,y:0},coordinates:{lat:o.state.meeting_lat,lng:o.state.meeting_lng},label:o.state.meeting,symbol:'만남',kind:'meeting'})
  if(candidate&&feasible)pins.push({id:'candidate',point:{x:0,y:0},coordinates:candidate,label:'중간 수령점 후보',symbol:'후보',kind:'meeting'})
  let suggestedDate:string|null=null
  try{const meta=JSON.parse(o.post?.note??'{}');if(typeof meta.starts_at==='string')suggestedDate=meta.starts_at}catch{/* Existing plain-text notes have no suggested date. */}
  const propose=(data:Record<string,unknown>)=>o.act(o.state?.meeting_required?'meeting-choose':'meeting',{...data,expected:o.state?.meeting_revision})
  const content=<>
    {!settingsOnly&&<section className="ux-place-candidates"><h3>함께 모일 중간 장소 추천</h3><p className="baef-muted">출발점 공유 {positions.length}/{o.members.length}명 · 직선거리 기준 각자 최대 400m예요. 실제 도보 경로와 출입 가능 여부를 함께 확인해 주세요.</p>
      {editable&&<OriginSharingSettings compact/>}
      {!recommendations.ready&&<p role="status">{o.members.length<2?'참가자가 수락되면 중간 장소를 추천해요.':`위치 공유 대기 · ${o.members.filter(m=>!positions.some(p=>p.user_id===m.user_id)).map(m=>s.nickname(m.user_id)).join(', ')}님이 출발점을 공유하면 자동으로 추천해요.`}</p>}
      {recommendations.candidates.map((p,index)=><div key={p.id}><ActionButton secondary disabled={!editable||!!o.state?.nearby_agreed||o.state?.meeting===p.name&&o.state.meeting_lat===p.lat&&o.state.meeting_lng===p.lng} onClick={()=>void propose({meeting:p.name,time:null,lat:p.lat,lng:p.lng})}>{index===0?'추천 · ':''}{p.name} · 최대 약 {Math.max(...p.distances)}m · 선택·수락</ActionButton><p className="baef-muted">{positions.map((person,i)=>`${s.nickname(person.user_id)} ${p.distances[i]}m`).join(' · ')}</p></div>)}
      {candidate&&<><p className="baef-muted">중간 지점 · {positions.map((person,i)=>`${s.nickname(person.user_id)} 약 ${Math.ceil(distanceM(points[i],candidate))}m`).join(' · ')}</p>{editable&&!o.state?.nearby_agreed&&<ActionButton secondary disabled={o.state?.meeting_lat===candidate.lat&&o.state.meeting_lng===candidate.lng} onClick={()=>void propose({meeting:'중간 지점 · 채팅에서 상세 위치 확인',time:null,lat:candidate.lat,lng:candidate.lng})}>지도 중간 지점 선택·수락</ActionButton>}<p className="baef-muted">중간 지점은 계산된 위치예요. 지도와 채팅에서 안전하게 만날 수 있는 공개 장소인지 확인해 주세요.</p></>}
      {recommendations.ready&&!recommendations.candidates.length&&<p role="status">{candidate?'400m 안의 등록된 공개 장소가 없어요. 지도 중간 지점을 보고 구체적인 만날 장소를 조율해 주세요.':'모두가 400m 이내로 이동할 수 있는 지점이 없어요. 출발 위치를 확인하거나 채팅에서 다시 조율해 주세요.'}</p>}
    </section>}
    <details className="baef-order-details"><summary>참가자 위치·중간 지점 지도</summary><OriginSharingSettings/>
      {!!pins.length&&<div className="baef-order-map"><Suspense fallback={<p>지도 불러오는 중…</p>}><LocationMap pins={pins} onSelect={()=>{}} title="함께 수령할 참가자와 장소" center={pins[0].coordinates}/></Suspense></div>}

    </details>
    {editable&&o.state&&<details className="baef-order-details"><summary>다른 장소 직접 입력</summary><MeetingEditor key={o.selectedId} state={o.state} suggestedDate={suggestedDate}/></details>}
    {o.members.length!==2&&o.state?.phase==='menu'&&<p className="baef-muted">내 근처에서 받기는 2인 모임에서 선택할 수 있어요.</p>}{o.members.length===2&&o.state?.phase==='menu'&&<details className="baef-order-details" open={!!o.state.nearby_requester&&!o.state.nearby_agreed}><summary>내 근처에서 받기</summary><p className="baef-muted">배달 주소를 요청자 근처로 정해요. 요청자는 배달비 전액, 이동하는 상대는 배달비 0원이에요. 상대가 동의해야 적용돼요.</p>{o.state.nearby_requester?<><p>{s.nickname(o.state.nearby_requester)}님의 제안 · {o.state.nearby_address}</p><b>{o.state.nearby_agreed?'상대 동의 완료':'상대 동의 대기'}</b>{o.state.nearby_requester!==o.uid&&!o.state.nearby_agreed&&<ActionButton onClick={()=>void o.act('nearby-agree')}>이 장소로 이동하고 배달비 0원에 동의</ActionButton>}<ActionButton secondary onClick={()=>void o.act('nearby-reset')}>제안 취소·다시 조율</ActionButton></>:<><label className="baef-order-field">내 근처 공개 수령 장소<input value={address} maxLength={200} onChange={e=>setAddress(e.target.value)} placeholder="건물 앞 등 만날 수 있는 장소"/></label><ActionButton disabled={!address.trim()} onClick={()=>void o.act('nearby-propose',{address:address.trim()})}>내 근처 수령 제안</ActionButton></>}</details>}
  </>
  return standalone?<section className="meeting-step-tools">{content}</section>:<InfoDetails id="order-meeting" title="수령 장소" initiallyOpen={o.state?.phase==='menu'&&(!hasMeeting(o.state.meeting)||!!o.state.nearby_requester&&!o.state.nearby_agreed&&o.state.nearby_requester!==o.uid)} summary={<>{o.state?.meeting||o.post?.meeting||'장소 미정'} · {timingSummary(o.state)}{o.state?.nearby_requester&&!o.state.nearby_agreed&&' · 근처 수령 제안 동의 대기'}</>}>{content}</InfoDetails>
}
export function OrderMeeting({pop,push}:{pop:()=>void;push:Navigate}){
 const o=useDeliveryLifecycle(),s=useSharedDelivery(),d=useMenuDiscovery()
 const agreement=meetingAgreement(o.state,o.members,o.uid)
 if(!o.post||!o.state)return null
 const baskets=d.baskets.filter(b=>b.post_id===o.selectedId&&o.members.some(m=>m.user_id===b.user_id))
 const amount=baskets.reduce((n,b)=>n+b.total,0)
 const platform=platformCheckout(o.state,o.orderPeople)
 const reason=!agreement.complete?'모두 같은 수령 장소를 수락해야 해요.':!pickupAgreed(o.state,o.members)?'비대면 수령 안내에 모두 동의해 주세요.':o.state.nearby_requester&&!o.state.nearby_agreed?'내 근처 수령 제안의 동의가 필요해요.':amount<o.post.min_order?'최소주문금액을 채워 주세요.':o.post.pricing_source==='store'&&readStoreQuote(o.state.store_quote)?.status!=='quoted'&&readStoreQuote(o.state.store_quote)?.status!=='locked'?'수령 장소의 지도 위치를 지정해 주세요.':!platform&&(!o.state.bank||!o.state.account||!o.state.holder)?'메뉴 단계에서 리더 계좌를 등록해 주세요.':''
 const reject=async()=>{if(await o.act('meeting-reject',{expected:o.state?.meeting_revision}))push('chat')}
 const next=async()=>{
  if(!o.owner)return
  if(o.post?.status==='open'&&!await s.act('close',o.post.id))return
  if(await o.act(platform?'platform-finalize':'finalize',platform?{expected:o.state?.updated_at}:{}))push('payment')
 }
 const view=meetingChoiceView(o.state,o.orderPeople,o.members)
 const here=()=>{if(agreement.selected)void o.act('meeting-accept',{expected:o.state?.meeting_revision});else if(view.current)void o.act('meeting-choose',{meeting:view.current.geometric?'중간 지점 · 채팅에서 상세 위치 확인':view.current.name,lat:view.current.point?.lat??null,lng:view.current.point?.lng??null,time:null,expected:o.state?.meeting_revision})}
 const primary=agreement.complete?(o.owner?<ActionButton disabledReason={reason} onClick={()=>void next()}>결제로 계속</ActionButton>:<p className="meeting-footer-status" role="status">모두 수락했어요. 리더가 결제를 준비하고 있어요.</p>):agreement.mine==='accepted'?<p className="meeting-footer-status" role="status">상대방 확인 중 · {agreement.accepted}/{o.members.length}명 수락</p>:<ActionButton disabledReason={!view.current?'출발점을 확인하거나 채팅에서 장소를 정해 주세요.':''} onClick={here}>여기서 받기</ActionButton>
 return <Page title="어디서 함께 받을까요?" pop={pop} footer={<>{primary}<button type="button" className="meeting-chat-link" disabled={o.busy} onClick={()=>void reject()}>채팅에서 정하기</button></>}>
  <p className="meeting-intro">추천 장소를 확인하고 함께 수락해 주세요.</p>
  <OriginSharingSettings compact/>
  <MeetingSelection/>
  <details className="meeting-options"><summary>수령 옵션</summary><MeetingTools standalone settingsOnly/><PickupMethod/></details>
 </Page>
}
export function OrderMenu({pop,push}:{pop:()=>void;push:Navigate}){
  const o=useDeliveryLifecycle(),s=useSharedDelivery(),d=useMenuDiscovery(),accountFeedback=useSaveFeedback()
  const [tool,setTool]=useState<'menus'|'meeting'|'account'|'people'|null>(null)
  if(!o.post)return <Page title="주문 진행" pop={pop}><p>참여 중인 모임을 선택해 주세요.</p></Page>
  const orders=d.baskets.filter(b=>b.post_id===o.post!.id&&o.members.some(m=>m.user_id===b.user_id)&&b.total>0)
  const amount=orders.reduce((sum,b)=>sum+b.total,0)
  const meetingReady=hasMeeting(o.state?.meeting)
  const platform=platformCheckout(o.state,o.orderPeople)
  const accountReady=platform||!!o.state?.bank&&!!o.state.account&&!!o.state.holder
  const ownMenuSaved=orders.some(b=>b.user_id===o.uid)
  const preparation=orderPreparation({owner:o.owner,platform,virtualLeader:!!s.isVirtual?.(o.post.owner_id),recruitmentOpen:o.post.status==='open',ownMenuSaved,memberCount:o.members.length,menuCount:orders.length,amount,goal:o.post.min_order,meetingReady,accountReady,contactlessAgreed:!!o.state&&pickupAgreed(o.state,o.members),nearbyPending:!!o.state?.nearby_requester&&!o.state.nearby_agreed,nearbyRequesterIsMe:o.state?.nearby_requester===o.uid,transferReviewPending:o.orderPeople.some(p=>p.transfer_review_pending)})
  const {guide,finalizeReason}=preparation
  const account=async(e:FormEvent<HTMLFormElement>)=>{e.preventDefault();const version=accountFeedback.begin(),f=new FormData(e.currentTarget);if(await o.act('account',{bank:f.get('bank'),account:f.get('account'),holder:f.get('holder')})){accountFeedback.saved(version);s.setNotice('리더 계좌를 저장했어요.')}}
  const ownBasket=orders.find(b=>b.user_id===o.uid)
  const pendingRequests=s.members.filter(m=>m.post_id===o.selectedId&&m.status==='pending'&&m.active).length
  const legacyPrimary= <>{o.state?.phase==='menu'?(o.owner?<>{o.members.length<2?<ActionButton onClick={()=>push('applicants')}>함께할 배프·신청자 확인</ActionButton>:o.post.status==='open'?<ActionButton disabled={s.busy} onClick={()=>void s.act('close',o.post!.id)}>현재 인원으로 모집 마감</ActionButton>:<ActionButton disabledReason={o.post.status!=='closed'?'모집 마감 상태를 확인해 주세요.':finalizeReason} onClick={()=>void o.act(platform?'platform-finalize':'finalize',platform?{expected:o.state?.updated_at}:{}).then(ok=>{if(ok)push('payment')})}>{platform?'주문 확정하고 결제로':'주문 확정하고 송금으로'}</ActionButton>}</>:<><p className="baef-muted">리더가 주문을 확정하면 {platform?'결제':'송금'} 단계가 열려요.</p><ActionButton secondary onClick={()=>push('chat')}>채팅에서 함께 확인하기</ActionButton></>):<ActionButton onClick={()=>push(o.state?.phase==='completed'?'complete':'payment')}>다음 진행 확인</ActionButton>}</>
  const primary=o.state?.meeting_required&&o.state.phase==='menu'?<ActionButton disabledReason={menuStepReady(o.selectedId,o.members,d.baskets)?'':'참가자 모두 메뉴를 저장하면 장소 추천으로 이어져요.'} onClick={()=>push('meeting')}>메뉴 확인 · 장소 추천으로</ActionButton>:legacyPrimary
  return <Page title="내 메뉴와 주문 준비" pop={pop} footer={primary}>
    <OriginSharingSettings compact/><CheckoutChangeNotice/><CancelOrderControl onCancelled={()=>push('orders')}/><RoomTimeEditor/><div className="live-order-role"><span>{o.owner?'리더':'참가자'} · {o.members.length}명 함께 주문</span><button onClick={()=>push('chat')}><Icon name="chat" size={17}/>채팅</button></div>
    {o.state?.meeting_required&&<OrderGuide title={ownMenuSaved?'함께할 배프의 메뉴를 기다려요':'내 메뉴를 골라 저장해 주세요'} description="모두 메뉴를 저장하면 다음 장소 단계에서 중간 장소를 추천해요. 지금 장소를 정할 필요는 없어요."/>}
    {o.state?.phase==='menu'&&!o.state.meeting_required&&<><OrderGuide title={guide.title} description={guide.description}/>{guide.target&&guide.target!=='order-confirm'&&<button className="baef-text-action baef-guide-link" onClick={()=>setTool(guide.target==='order-menus'?'menus':guide.target==='order-account'?'account':'meeting')}>{guide.action} →</button>}<ul className="baef-prep-checks"><li data-done={preparation.menusReady}><span>{preparation.menusReady?'✓':'○'}</span>메뉴 {orders.length}/{o.members.length}명</li><li data-done={preparation.meetingReady}><span>{preparation.meetingReady?'✓':'○'}</span>수령 장소</li>{(!!o.state?.nearby_requester||o.state?.pickup_mode==='contactless')&&<li data-done={preparation.pickupReady}><span>{preparation.pickupReady?'✓':'○'}</span>수령 방식 동의</li>}{o.owner&&!platform&&<li data-done={preparation.accountReady}><span>{preparation.accountReady?'✓':'○'}</span>리더 계좌</li>}</ul></>}
    {o.owner&&pendingRequests>0&&<button className="live-order-applicants" onClick={()=>push('applicants')}><Icon name="users" size={23}/><span><b>참가 신청 {pendingRequests}명이 기다려요</b><small>프로필과 후기를 보고 수락해 주세요</small></span><Icon name="chevron" size={18}/></button>}
    <section className="live-order-menu-summary"><div className="baef-section-title"><h2>내 주문 메뉴</h2>{o.state?.phase==='menu'&&<button className="baef-text-action" onClick={()=>setTool('menus')}>{ownBasket?'수정':'메뉴 담기'}<Icon name="edit" size={15}/></button>}</div>{ownBasket?<><p>{ownBasket.items.map(i=>`${i.name} ${i.quantity}개`).join(' · ')}</p><strong>{money(ownBasket.total)}</strong></>:<button className="live-empty-menu" onClick={()=>setTool('menus')}><Icon name="plus" size={22}/>먹고 싶은 메뉴를 담아 주세요</button>}</section>
    {!o.state?.meeting_required&&<section className="live-order-meeting-summary"><div className="baef-section-title"><h2>수령 장소</h2><button className="baef-text-action" onClick={()=>setTool('meeting')}>{o.state?.phase==='menu'?(hasMeeting(o.state.meeting)?'변경':'추천 보기'):'확인'}</button></div><button className="live-order-summary-row" onClick={()=>setTool('meeting')}><span className="bv-round-icon"><Icon name="pin"/></span><span><b>{o.state?.meeting||o.post.meeting||'함께 정해 주세요'}</b><small>{timingSummary(o.state)} · {o.state?.nearby_agreed?'내 근처 수령':o.state?.pickup_mode==='contactless'?'비대면 수령':'직접 만나기'}</small></span><Icon name="chevron" size={18}/></button>{o.state?.nearby_requester&&!o.state.nearby_agreed&&<button className="live-pickup-pending" onClick={()=>setTool('meeting')}>{o.state.nearby_requester===o.uid?'내 수령 제안을 확인하고 있어요':'내 근처 수령 제안이 왔어요 · 확인하기 →'}</button>}{o.state&&!pickupAgreed(o.state,o.members)&&<button className="live-pickup-pending" onClick={()=>setTool('meeting')}>비대면 수령 안내에 동의해 주세요 →</button>}</section>}
    {o.owner&&!platform&&o.state?.phase==='menu'&&<button className="live-order-account" onClick={()=>setTool('account')}><Icon name="wallet" size={24}/><span><b>송금받을 계좌</b><small>{accountReady?`${o.state.bank} · ${o.state.holder}`:'아직 등록하지 않았어요'}</small></span>{accountReady?<Icon name="check" size={19}/>:<span className="baef-text-action">등록하기 →</span>}</button>}
    {platform&&<div className="platform-order-note"><Icon name="bag" size={22}/><p>각자 내 금액만 결제하면<br/><b>배프가 가게에 주문을 전달해요.</b></p></div>}
    <button className="live-order-people" onClick={()=>setTool('people')}><Icon name="users" size={23}/><span><b>함께하는 배프 {o.members.length}명</b><small>주문 메뉴·프로필·거래 후기 보기</small></span><Icon name="chevron" size={18}/></button>
    <p className="live-order-cost">현재 모인 메뉴 <b>{money(amount)}</b> · 최소주문 {money(o.post.min_order)}<br/>{o.state?.nearby_agreed?<><span>{o.state.nearby_requester===o.uid?'내가 배달비 전액 부담':'이동하는 내 배달비'}</span> <b>{money(o.state.nearby_requester===o.uid?o.post.delivery_fee:0)}</b></>:<>균등 분담 시 배달비 약 <b>{money(Math.ceil(o.post.delivery_fee/Math.max(2,o.members.length)))}</b>씩</>}</p><WalkingRewardPlan/>
    {tool==='menus'&&<Modal title="내 메뉴 확인" close={()=>setTool(null)}><BasketEditor postId={o.post.id}/></Modal>}
    {tool==='meeting'&&<Modal title="수령 장소와 방법" close={()=>setTool(null)}><MeetingTools/><PickupMethod/>{o.error&&<p role="alert" className="baef-error">{o.error}</p>}</Modal>}
    {tool==='account'&&o.state&&<Modal title="송금받을 계좌" close={()=>setTool(null)}><p className="baef-muted">함께 주문하는 참가자가 이 계좌로 송금해요.</p><form className="baef-order-form" onChange={accountFeedback.change} onSubmit={async e=>{await account(e)}}><label>은행<input name="bank" defaultValue={o.state.bank} maxLength={30} required/></label><label>계좌번호<input name="account" defaultValue={o.state.account} maxLength={40} inputMode="numeric" required/></label><label>예금주<input name="holder" defaultValue={o.state.holder} maxLength={30} required/></label><button className="baef-button" disabled={o.busy}>{o.busy?'저장 중…':'계좌 저장'}</button><SaveFeedback status={accountFeedback.status}/>{o.error&&<p role="alert" className="baef-error">{o.error}</p>}</form></Modal>}
    {tool==='people'&&<Modal title="함께하는 배프" close={()=>setTool(null)}><BasketEditor postId={o.post.id}/><OrderParticipants/></Modal>}
  </Page>
}
export function OrderPayment({pop,push}:{pop:()=>void;push:Navigate}){
  const o=useDeliveryLifecycle(),s=useSharedDelivery(),[copy,setCopy]=useState('')
  useEffect(()=>{if(copy!=='계좌번호를 복사했어요.')return;const timer=setTimeout(()=>setCopy(''),2000);return()=>clearTimeout(timer)},[copy])
  if(o.state?.checkout_mode==='platform'&&o.post)return <PlatformPayment pop={pop} push={push}/>
  if(!o.state||!o.post)return <Page title="송금 현황" pop={pop}><p>모임을 선택해 주세요.</p></Page>
  if(o.state.phase==='menu'&&!o.orderPeople.some(p=>p.transfer_review_pending||p.refund_due>0))return <Page title="송금 현황" pop={pop}><p>메뉴·계좌·수령 장소를 정하고 주문 내용을 확정하면 송금할 수 있어요.</p><ActionButton onClick={()=>push('menu')}>메뉴와 주문 확정으로</ActionButton></Page>
  if(s.isVirtual?.(o.post.owner_id)&&o.state.phase!=='cancelled'&&o.members.some(m=>m.user_id===o.uid))return <Page title="내 주문 결제" pop={pop} footer={o.state.phase==='payment'?<ActionButton onClick={()=>void o.act('platform-adopt')}>내 금액 결제로 이동</ActionButton>:<ActionButton onClick={()=>push(o.state!.phase==='arrived'?'receipt':o.state!.phase==='completed'?'complete':'delivery')}>진행 상태 확인</ActionButton>}>
    <OrderGuide title="내 금액을 결제하면 주문할 수 있어요" description="아래 버튼에서 결제 금액을 확인해 주세요. 모두 결제하면 배프가 가게에 주문을 전달해요."/>
    <section className="baef-payment-amount"><span>내 예상 부담액</span><strong>{money(o.mine?orderDue(o.mine):0)}</strong></section>
    <p className="baef-muted">{s.nickname(o.post.owner_id)} · {phaseLabel[o.state.phase]}</p>
  </Page>
  const members=o.orderPeople.filter(p=>o.members.some(m=>m.user_id===p.user_id))
  const paid=members.filter(p=>p.user_id!==o.post!.owner_id&&remainingTransfer(p)===0).length
  const platformSupport=o.state.coupon_funding==='platform'?members.reduce((sum,p)=>sum+p.coupon_discount,0):0
  const ledger=members.map(p=><div className="baef-ledger-person" key={p.user_id}><b>{s.nickname(p.user_id)}</b><span>{money(orderDue(p))}</span><small>{s.isVirtual?.(p.user_id)?'가상 참가자 · 준비 완료':p.user_id===o.post!.owner_id?o.state!.leader_ready?'결제 준비 완료':'결제 준비 전':remainingTransfer(p)===0?'입금 확인 완료':p.claimed_amount>p.confirmed_amount?'리더 확인 대기':'송금 전'}</small>{o.owner&&!s.isVirtual?.(p.user_id)&&p.user_id!==o.uid&&p.claimed_amount>p.confirmed_amount&&o.state!.phase==='payment'&&<ActionButton secondary onClick={()=>void o.act('confirm-transfer',{user_id:p.user_id})}>{s.nickname(p.user_id)} 입금 확인</ActionButton>}</div>)
  const paymentAction=o.members.some(m=>m.user_id===o.uid)&&o.state.phase==='payment'&&(o.owner?(!o.state.leader_ready?<ActionButton onClick={()=>void o.act('leader-ready')}>내 결제 준비 완료</ActionButton>:<ActionButton disabledReason={paid!==o.members.length-1?'모든 참가자의 입금을 확인해 주세요.':o.orderPeople.some(p=>p.transfer_review_pending)?'취소한 참가자의 송금 여부를 먼저 확인해 주세요.':o.orderPeople.some(p=>p.refund_due>0)?'남은 환불 확인을 마쳐 주세요.':''} onClick={()=>{if(confirm('배달앱에서 주문을 완료했나요? 이후에는 일반 취소가 불가능해요.'))void o.act('order').then(ok=>{if(ok)push('delivery')})}}>배달앱 주문 완료 기록</ActionButton>):<ActionButton disabledReason={!o.mine?'내 주문 정보를 불러오는 중이에요.':remainingTransfer(o.mine)===0?'입금 확인이 완료됐어요.':o.mine.claimed_amount>o.mine.confirmed_amount?'리더의 입금 확인을 기다리고 있어요.':''} onClick={()=>void o.act('claim-transfer')}>송금했어요</ActionButton>)
  return <Page title={o.state.phase==='cancelled'?'취소·환불 현황':o.owner?'입금 확인과 주문':'리더에게 송금'} pop={pop} footer={paymentAction}>
    <CancelOrderControl onCancelled={()=>push('orders')}/>{o.state.phase!=='cancelled'&&o.state.phase!=='menu'&&o.members.some(m=>m.user_id===o.uid)&&<>{o.state.phase==='payment'&&<OrderGuide title={o.owner?'참가자의 입금 확인 → 배달앱에서 주문':'계좌 확인 → 송금 → 송금 완료 표시'} description={o.owner?'각 참가자의 입금을 확인한 뒤 배달앱에서 주문하고, 아래에서 주문 완료를 기록해 주세요.':'아래 계좌로 내 금액을 보내고 ‘송금했어요’를 눌러 주세요. 리더가 입금을 확인하고 최종 주문해요.'}/>}
      {o.mine&&<section className="baef-payment-amount"><span>{o.owner?'내 부담액':'총 송금액'}</span><strong>{money(orderDue(o.mine))}</strong>{!o.owner&&<p className="baef-muted">{remainingTransfer(o.mine)===0?'입금 확인 완료':o.mine.claimed_amount>o.mine.confirmed_amount?'리더 입금 확인 대기':`남은 송금액 ${money(remainingTransfer(o.mine))}`}</p>}<details className="baef-amount-breakdown"><summary>금액 상세</summary><div className="baef-bill"><p>내 음식값 <b>{money(o.mine.food_total)}</b></p><p>내 배달비 <b>{money(o.mine.fee)}</b></p>{o.mine.coupon_discount>0&&<p>{o.state.coupon_funding==='platform'?'배프 지원 쿠폰':'쿠폰'} <b>−{money(o.mine.coupon_discount)}</b></p>}</div></details></section>}
      <section className="baef-profile-section baef-bank-card"><h2>{o.state.bank} · {o.state.holder}</h2><p className="baef-account-number">{o.state.account}</p><button className="baef-text-action" onClick={()=>void navigator.clipboard.writeText(o.state!.account).then(()=>setCopy('계좌번호를 복사했어요.')).catch(()=>setCopy('복사하지 못했어요. 계좌번호를 직접 확인해 주세요.'))}>계좌번호 복사</button>{copy&&<p role="status" className="baef-muted">{copy}</p>}</section>
      {o.state.nearby_agreed&&<p className="baef-muted">내 근처 수령 · 요청자 {s.nickname(o.state.nearby_requester!)}님이 배달비 전액 부담</p>}
      {o.state.phase==='payment'&&o.couponEligible&&o.state.coupon_funding==='platform'&&!o.owner&&!o.state.nearby_agreed&&!o.mine?.coupon_discount&&<ActionButton secondary onClick={()=>void o.act('coupon')}>배프 지원 쿠폰 적용 · 최대 1,000원</ActionButton>}
      {o.owner?<section className="baef-profile-section"><h2>참가자 입금 확인 {paid}/{Math.max(0,o.members.length-1)}</h2>{ledger}</section>:<InfoDetails title="전체 입금 현황" summary={`${paid}/${Math.max(0,o.members.length-1)}명 확인 완료`}>{ledger}</InfoDetails>}
      {platformSupport>0&&<section className="baef-bill"><p>참여자 부담 합계 <b>{money(members.reduce((sum,p)=>sum+orderDue(p),0))}</b></p><p>배프 쿠폰 지원 <b>{money(platformSupport)}</b></p><p className="total">전체 주문금액 <b>{money(members.reduce((sum,p)=>sum+p.food_total+p.fee,0))}</b></p></section>}
      {['ordered','delivering','arrived','completed'].includes(o.state.phase)&&<ActionButton onClick={()=>push(o.state!.phase==='completed'?'complete':'delivery')}>주문 진행 확인</ActionButton>}
    </>}
    {o.state.phase==='cancelled'&&s.chatReadable&&<ActionButton secondary onClick={()=>push('chat')}>취소 전 채팅 보기</ActionButton>}
    {o.orderPeople.filter(p=>p.transfer_review_pending).map(p=><section className="baef-profile-section" key={`check:${p.user_id}`}><h2>{s.nickname(p.user_id)} 송금 여부 확인 중</h2><p className="baef-muted">송금 표시 금액 {money(p.claimed_amount)} · 확인된 입금 {money(p.confirmed_amount)}<br/>추가 송금 여부를 확인한 뒤 환불할 금액을 확정해요.</p>{o.owner&&<ActionButton secondary onClick={()=>{if(confirm(`${s.nickname(p.user_id)}님의 총 입금액 ${money(p.claimed_amount)}이 계좌에서 확인되었나요?`))void o.act('confirm-cancelled-transfer',{user_id:p.user_id})}}>계좌에서 입금 확인했어요</ActionButton>}{p.user_id===o.uid&&<ActionButton secondary onClick={()=>{if(confirm('리더가 확인한 금액 외에 추가로 송금하지 않았고, 송금 표시를 잘못 누른 것이 맞나요?'))void o.act('retract-transfer-claim')}}>송금 표시를 잘못 눌렀어요</ActionButton>}</section>)}
    {o.orderPeople.filter(p=>p.refund_due>0).map(p=><section className="baef-profile-section" key={p.user_id}><h2>{s.nickname(p.user_id)} 환불 {money(p.refund_due)}</h2><p className="baef-muted">{p.refund_sent?'환불 보냄 · 수령 확인 대기':'리더 환불 대기'}</p>{o.owner&&!p.refund_sent&&<ActionButton secondary disabledReason={p.transfer_review_pending?'추가 송금 여부를 먼저 확인해 주세요.':''} onClick={()=>void o.act('refund-sent',{user_id:p.user_id})}>환불을 보냈어요</ActionButton>}{p.user_id===o.uid&&p.refund_sent&&<ActionButton disabledReason={p.transfer_review_pending?'추가 송금 여부를 먼저 확인해 주세요.':''} onClick={()=>void o.act('refund-received')}>환불을 받았어요</ActionButton>}</section>)}
  </Page>
}
export function OrderDelivery({pop,push}:{pop:()=>void;push:Navigate}){
  const o=useDeliveryLifecycle(),d=useMenuDiscovery(),s=useSharedDelivery()
  const platform=o.state?.checkout_mode==='platform'
  const people=o.orderPeople.filter(p=>o.members.some(m=>m.user_id===p.user_id))
  const baskets=d.baskets.filter(b=>b.post_id===o.selectedId&&o.members.some(m=>m.user_id===b.user_id))
  const accepted=!!o.state?.platform_accepted_at
  const progress=o.state?.phase==='completed'||o.state?.phase==='arrived'?3:o.state?.phase==='delivering'?2:accepted?1:0
  const managed=platform&&!!o.state?.platform_delivery_managed
  const preparing=managed&&o.state?.phase==='arrived'&&!readyAt(o.state)
  const realLeader=o.owner&&!s.isVirtual?.(o.post?.owner_id??'')
  const arrivingLeader=!managed&&realLeader&&['ordered','delivering'].includes(o.state?.phase??'')
  const arrivalAction=arrivingLeader?<><ActionButton disabledReason={platform&&!accepted?'가게의 주문 접수를 기다리고 있어요.':''} onClick={()=>void o.act('arrive')}>{o.state?.pickup_mode==='contactless'?'음식 도착 · 놓을 장소 준비':'음식 도착 · 수령 가능 알리기'}</ActionButton><p className="baef-muted">음식이 실제로 도착한 뒤 눌러 주세요.</p></>:undefined
  const preparationAction=preparing&&realLeader?(o.state?.pickup_mode==='contactless'?<><ActionButton onClick={()=>push('receipt')}>음식 놓고 수령 준비하기</ActionButton><p className="baef-muted">합의한 장소에 놓고 사진을 등록해 주세요.</p></>:<><ActionButton onClick={()=>void o.act('delivery-ready')}>수령 준비 완료</ActionButton><p className="baef-muted">음식을 구분해 전달할 준비가 끝난 뒤 눌러 주세요.</p></>):undefined
  const guide=o.state?.phase==='completed'?{title:'모두 음식을 받았어요',description:'완료한 주문과 수령 내역을 확인해 주세요.'}:preparing?{title:realLeader?'음식을 나눌 준비를 마쳐 주세요':'배달이 도착했어요. 수령 준비 중이에요',description:realLeader?(o.state?.pickup_mode==='contactless'?'음식을 합의한 장소에 놓고 사진을 등록해 주세요.':'참가자의 음식을 구분한 뒤 아래에서 수령 준비 완료를 눌러 주세요.'):'리더가 음식을 구분하거나 놓을 장소를 준비하고 있어요. 준비가 끝나면 배프가 알려드려요.'}:managed&&o.state?.phase==='arrived'?{title:'수령 준비가 끝났어요',description:'수령 장소에서 내 음식을 받은 뒤 수령 완료를 눌러 주세요.'}:arrivingLeader?{title:platform&&!accepted?'가게의 주문 접수를 기다리고 있어요.':'음식이 도착하면 참가자에게 알려 주세요',description:platform&&!accepted?'가게 접수 후 배달이 진행돼요. 음식을 받으면 아래 도착 버튼으로 참가자에게 알려 주세요.':o.state?.pickup_mode==='contactless'?'음식을 받으면 아래 버튼을 누르고, 놓을 장소와 사진을 준비해 주세요.':'음식을 받으면 아래 도착 버튼을 눌러 주세요. 참가자에게 수령 가능 알림이 전해져요.'}:platform&&o.state?{title:merchantStatus(o.state),description:'배프가 예상 도착 시간과 배달 상태를 안내해요. 배달 도착 후 수령 준비가 끝나면 알려드려요.'}:{title:'음식이 도착할 때까지 기다려 주세요',description:o.state?.pickup_mode==='contactless'?'리더가 음식을 놓았다는 알림을 보내면 사진을 확인하고 찾아가세요.':'리더의 도착 알림을 기다려 주세요. 알림이 오면 수령 장소를 확인하고 내 음식을 받아요.'}
  return <Page title="주문·배달 현황" pop={pop} footer={preparationAction??arrivalAction}>
    <OrderGuide title={guide.title} description={guide.description}/>
    {platform&&o.post&&<OrderBranchNotice restaurant={o.post.restaurant} point={meetingBranchPoint(o.state)} quote={o.state?.store_quote} ordered/>}
    <WalkingDepartureAction/>
    {platform&&o.state?<section className="platform-merchant-card">
      <small>주문번호 BF-{o.selectedId?.replace(/-/g,'').slice(-10).toUpperCase()}</small>
      <h2>{displayStoreName(o.post?.restaurant)}<br/>{merchantStatus(o.state)}</h2>
      <ol className="platform-merchant-steps" aria-label="가게 주문 진행">{['주문 전달','가게 접수','배달 중','도착'].map((label,i)=><li key={label} data-done={i<=progress} aria-current={i===progress?'step':undefined}><i/>{label}</li>)}</ol>
      <p className="baef-muted">{accepted?'가게에 메뉴와 수량, 수령 장소를 전달했어요.':'결제를 모아 가게에 주문을 전달하고 있어요. 잠시만 기다려 주세요.'}</p>
      <details><summary>가게에 전달한 주문 보기</summary>{baskets.map(b=><div key={b.user_id}><p className="platform-receipt-line"><b>{s.nickname(b.user_id)}</b><span>{money(b.total)}</span></p>{b.items.map((item,i)=><p className="platform-receipt-line" key={i}><span>{item.name} {item.quantity}개</span></p>)}</div>)}<div className="baef-bill"><p>메뉴 합계 <b>{money(people.reduce((v,p)=>v+p.food_total,0))}</b></p><p>배달비 <b>{money(people.reduce((v,p)=>v+p.fee,0))}</b></p><p>배프 쿠폰 지원 <b>−{money(people.reduce((v,p)=>v+p.coupon_discount,0))}</b></p><p className="total">결제 합계 <b>{money(people.reduce((v,p)=>v+orderDue(p),0))}</b></p></div><p className="baef-muted">배달 받을 곳 · {o.state.meeting}</p></details>
    </section>:<><h2 className="baef-flow-status">{o.state?phaseLabel[o.state.phase]:'아직 주문 전이에요'}</h2><p className="baef-muted">리더가 배달앱에서 확인한 진행 상황을 기록해요.</p></>}
    <OrderTimingPanel/><MeetingTools/><WalkingRewardReceipt/>
    {o.owner&&!platform&&o.state?.phase==='ordered'&&<ActionButton disabledReason={platform&&!accepted?'가게의 주문 접수를 기다리고 있어요.':''} onClick={()=>void o.act('delivering')}>{platform?'배달 출발 확인':'배달 중으로 표시'}</ActionButton>}
    {['arrived','completed'].includes(o.state?.phase??'')&&<ActionButton onClick={()=>push(o.state!.phase==='completed'?'complete':'receipt')}>{preparing?'수령 준비 상태 보기':'내 음식 수령 확인'}</ActionButton>}
    {['menu','payment'].includes(o.state?.phase??'menu')&&<ActionButton secondary onClick={()=>push('payment')}>{platform?'결제·주문 준비 확인':'송금·주문 준비 확인'}</ActionButton>}
    <ActionButton secondary onClick={()=>push('chat')}>채팅방으로</ActionButton>
  </Page>
}
export function OrderReceipt({pop,push}:{pop:()=>void;push:Navigate}){
  const o=useDeliveryLifecycle(),s=useSharedDelivery()
  const now=useNow()
  const received=o.orderPeople.filter(p=>p.received_at&&o.members.some(m=>m.user_id===p.user_id)).length
  const ready=readyAt(o.state)
  const deadline=pickupGraceDeadline(o.state,o.mine?.pickup_notice_seen_at)
  const remaining=deadline==null?null:Math.max(0,Math.ceil((deadline-now)/1000))
  const managed=o.state?.checkout_mode==='platform'&&!!o.state.platform_delivery_managed
  const preparing=managed&&o.state?.phase==='arrived'&&!ready
  const realLeader=o.owner&&!s.isVirtual?.(o.post?.owner_id??'')
  const pendingFooter=realLeader&&o.state?.pickup_mode!=='contactless'?<><ActionButton onClick={()=>void o.act('delivery-ready')}>수령 준비 완료</ActionButton><p className="baef-muted">참가자의 음식을 구분한 뒤 눌러 주세요.</p></>:<p className="baef-muted" role="status">{realLeader?'아래에 음식 놓은 사진을 등록하면 수령 준비가 완료돼요.':'리더가 수령 준비를 마치면 배프가 알려드려요.'}</p>
  const footer=o.state?.phase==='completed'?<ActionButton onClick={()=>push('complete')}>모두 수령 완료 · 거래 마무리</ActionButton>:preparing?pendingFooter:managed&&!ready?<p className="baef-muted">배프의 배달 도착 안내를 기다려 주세요.</p>:<WalkingReceiptAction/>
  const guide=o.state?.phase==='completed'?{title:'모든 참가자가 음식을 받았어요',description:'거래를 마무리하고 이번 주문 내역을 확인해 주세요.'}:o.mine?.received_at?{title:'내 수령 확인을 마쳤어요',description:'모두 수령하면 거래가 완료돼요.'}:preparing?{title:realLeader?(o.state?.pickup_mode==='contactless'?'음식을 놓고 사진을 등록해 주세요':'음식을 구분한 뒤 수령 준비를 마쳐 주세요'):'배달이 도착했어요. 리더가 수령 준비 중이에요',description:realLeader?'수령 준비가 끝나면 참가자에게 수령 가능 알림이 전해져요.':'준비가 끝나면 배프가 알려드려요. 아직 수령 여유 시간은 시작되지 않았어요.'}:o.state?.pickup_mode==='contactless'&&!o.state.pickup_dropped_at?{title:'음식을 놓았다는 알림을 기다려 주세요',description:'사진과 수령 장소를 확인한 뒤 내 음식을 찾아가 주세요.'}:{title:'내 음식을 받은 뒤 수령을 확인해 주세요',description:'닉네임과 주문 메뉴를 확인하고, 실제로 찾아간 뒤 내 수령 완료를 눌러 주세요.'}
  return <Page title="음식 수령 확인" pop={pop} footer={footer}><h2 className="baef-flow-status">수령 확인 {received}/{o.members.length}</h2><p className="baef-muted">{o.state?.meeting} · {timingSummary(o.state)}</p><OrderGuide title={guide.title} description={guide.description}/><PickupMethod receipt/>{o.members.map(m=>{const p=o.orderPeople.find(p=>p.user_id===m.user_id);return <div className="baef-ledger-person" key={m.id}><b>{s.nickname(m.user_id)}</b><small>{p?.received_at?'수령 완료':p?.pickup_notice_seen_at?'안내 확인함 · 수령 전':'안내 미확인 · 수령 전'}</small>{o.owner&&m.user_id!==o.uid&&!p?.received_at&&canReportLate(o.state,p?.pickup_notice_seen_at,now)&&!p?.late_reported&&<ActionButton secondary onClick={()=>void o.act('late-report',{user_id:m.user_id})}>수령 지각 확인 요청</ActionButton>}</div>})}
    {ready&&!o.mine?.received_at&&!o.mine?.pickup_notice_seen_at&&<section className="baef-pickup-grace"><p>{o.owner?'음식이 준비됐다는 안내를 확인해 주세요.':'안내를 읽었다고 확인하면 수령 여유 시간 10분이 시작돼요. 이후 리더가 지각 확인을 요청할 수 있어요.'}</p><ActionButton onClick={()=>void o.act('pickup-notice-seen')}>수령 안내를 읽었어요</ActionButton></section>}{ready&&o.mine?.pickup_notice_seen_at&&!o.mine.received_at&&<section className="baef-pickup-grace"><p>안내 확인 · {new Date(o.mine.pickup_notice_seen_at).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'})}</p>{!o.owner&&remaining!=null&&<><b>{remaining>0?`수령 여유 시간 ${Math.floor(remaining/60)}분 ${String(remaining%60).padStart(2,'0')}초`:'수령 여유 시간 10분이 지났어요'}</b><p>{remaining>0?'음식을 받으면 아래 수령 완료를 눌러 주세요.':'리더가 지각 확인을 요청할 수 있어요. 늦어지면 채팅으로 상황을 알려 주세요.'} 지각은 별도 확인 절차를 거쳐요.</p></>}</section>}
    <WalkingRewardReceipt/>{o.state?.pickup_mode==='contactless'&&<ActionButton secondary onClick={()=>push('chat')}>음식이 없거나 다르면 채팅으로 확인</ActionButton>}
    {o.mine?.late_reported&&!o.mine.late_ack&&<section className="baef-profile-section"><h2>지각 확인 요청이 있어요</h2><p className="baef-muted">인정한 지각이 2회부터는 3일간 새 모집 참여가 제한돼요. 사실과 다르면 채팅으로 확인하거나 상대 프로필에서 신고할 수 있어요.</p><ActionButton secondary onClick={()=>{if(confirm('이번 수령 지각이 맞나요?'))void o.act('late-ack')}}>이번 지각을 인정해요</ActionButton></section>}
    {o.state?.phase!=='arrived'&&o.state?.phase!=='completed'&&<p className="baef-muted">음식 도착을 확인한 뒤 수령할 수 있어요.</p>}
  </Page>
}
export function OrderComplete({pop,push}:{pop:()=>void;push:Navigate}){
  const o=useDeliveryLifecycle(),s=useSharedDelivery()
  const canReview=o.members.some(m=>m.user_id!==o.uid&&!s.isVirtual?.(m.user_id))
  return <Page title="거래 완료" pop={pop}>{o.state?.phase==='completed'?<><h2 className="baef-flow-status">모든 배프가 음식을 받았어요.</h2><p className="baef-muted">{canReview?'함께한 사람에 대한 후기를 남겨 주세요.':'이번 모임의 기록과 이동 포인트를 확인해 보세요.'}</p><WalkingRewardPlan/><OrderParticipants/>{canReview&&<ActionButton onClick={()=>push('rating')}>별점·후기 남기기</ActionButton>}<ActionButton secondary onClick={()=>push('chat')}>지난 채팅 보기</ActionButton><ActionButton secondary onClick={()=>push('main')}>다음 메뉴 찾기</ActionButton></>:<><p>아직 모든 참가자가 수령하지 않았어요.</p><ActionButton onClick={()=>push('receipt')}>수령 현황 확인</ActionButton></>}</Page>
}
export function OrderRating({pop}:{pop:()=>void}){
  const o=useDeliveryLifecycle(),s=useSharedDelivery()
  return <Page title="함께한 배프 평가" pop={pop}>{o.state?.phase!=='completed'?<p>전원 수령 완료 후 평가할 수 있어요.</p>:o.members.filter(m=>m.user_id!==o.uid&&!s.isVirtual?.(m.user_id)).map(m=>{const saved=o.reviews.find(r=>r.post_id===o.selectedId&&r.subject_id===m.user_id&&r.reviewer_id===o.uid);return <section className="baef-profile-section" key={m.id}><h2>{s.nickname(m.user_id)}</h2>{saved?<p>★ {saved.stars} · {saved.comment||'평가 완료'}</p>:<form className="baef-order-form" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);await o.act('review',{user_id:m.user_id,stars:Number(f.get('stars')),comment:f.get('comment')})}}><label>별점<select name="stars" defaultValue="5">{[5,4,3,2,1].map(n=><option key={n} value={n}>{n}점</option>)}</select></label><label>간단한 후기<textarea name="comment" maxLength={500} placeholder="약속 시간, 소통, 수령 경험을 남겨 주세요."/></label><button className="baef-button" disabled={o.busy}>평가 저장</button></form>}</section>})}</Page>
}
export function OrderProfileExtras({push}:{push:Navigate}){
  const o=useDeliveryLifecycle(),s=useSharedDelivery()
  if(!s.session)return null
  return <><WalkingRewardWallet/><section className="baef-profile-section"><h2>내 평판과 이용 기록</h2><p>{o.myReputation?.rating!=null?`★ ${o.myReputation.rating}`:'아직 별점 없음'} · 공동배달 {o.myReputation?.trades??0}회 · 후기 {o.myReputation?.review_count??0}개</p>{s.me?.suspended_until&&new Date(s.me.suspended_until).getTime()>Date.now()&&<p className="baef-error">{new Date(s.me.suspended_until).toLocaleString('ko-KR')}까지 새 모집 참여가 제한돼요.</p>}<p className="baef-muted">인정한 수령 지각 {o.people.filter(p=>p.user_id===o.uid&&p.late_ack).length}회 · 2회부터 3일 제한</p></section>
    <InfoDetails title="우수 배프 혜택" summary={o.couponEligible?"쿠폰 사용 가능":"쿠폰 조건 보기"}><p>{o.couponEligible?'배달비 쿠폰 사용 가능':'별점 4.8 이상 · 완료 거래 5회부터 쿠폰을 받을 수 있어요.'}</p><p className="baef-muted">배프가 배달비를 최대 1,000원 지원해요. 계정당 1회, 일반 모임에서 결제 전에 사용할 수 있어요.</p></InfoDetails>
    <InfoDetails title="주문·환불 이력" summary={`${o.states.length}건`}>{o.states.map(v=>{const post=s.rawPosts.find(p=>p.id===v.post_id);if(!post)return null;return <button key={v.post_id} className="baef-history-row" onClick={()=>{s.selectPost(s.numberFor(v.post_id));push(v.phase==='cancelled'?'payment':v.phase==='completed'?'complete':'detail')}}><b>{displayStoreName(post.restaurant)}</b><span>{phaseLabel[v.phase]} ›</span></button>})}{!o.states.length&&<p className="baef-muted">참여한 주문이 여기에 쌓여요.</p>}</InfoDetails>
    <InfoDetails title="신고 처리 내역" summary={o.reports.some(r=>r.status==='pending')?'검토 중인 신고 있음':`${o.reports.length}건`}>{o.reports.map(r=><div className="baef-review" key={r.id}><b>{r.reporter_id===o.uid?'내가 접수한 신고':'나에 대한 신고'} · {r.reason}</b><p>{r.status==='pending'?'검토 대기':r.status==='confirmed'?'확인 후 처리':'종결'}</p>{r.resolution&&<p>{r.resolution}</p>}</div>)}{!o.reports.length&&<p className="baef-muted">접수된 신고가 없어요. 상대 프로필에서 신고할 수 있어요.</p>}</InfoDetails>{o.error&&<p className="baef-error" role="alert">{o.error}</p>}</>
}
