import {meetingBranchPoint} from './orderBranch'
import OrderBranchNotice from './OrderBranchNotice'
import {lazy,Suspense,useState} from 'react'
import {useDeliveryLifecycle} from './DeliveryLifecycle'
import {useSharedDelivery} from './SharedDelivery'
import {meetingAgreement} from './meetingStep'
import {meetingChoiceView,type MeetingChoice} from './meetingChoice'
import {Modal} from './ui/Modal'
import type {MapPin} from './LocationMap'
const LocationMap=lazy(()=>import('./LocationMap'))
export default function MeetingSelection(){
 const o=useDeliveryLifecycle(),s=useSharedDelivery(),[alternatives,setAlternatives]=useState(false)
 const view=meetingChoiceView(o.state,o.orderPeople,o.members),agreement=meetingAgreement(o.state,o.members,o.uid)
 const choose=async(c:MeetingChoice)=>{if(await o.act('meeting-choose',{meeting:c.geometric?'중간 지점 · 채팅에서 상세 위치 확인':c.name,lat:c.point?.lat??null,lng:c.point?.lng??null,time:null,expected:o.state?.meeting_revision}))setAlternatives(false)}
 const current=view.current
 const pins:MapPin[]=current?.point?[...view.positions.map(p=>({id:p.user_id,point:{x:0,y:0},coordinates:{lat:p.latitude!,lng:p.longitude!},label:s.nickname(p.user_id),symbol:p.user_id===o.uid?'나':s.nickname(p.user_id).slice(0,1),kind:p.user_id===o.uid?'me' as const:'person' as const})),{id:'place',point:{x:0,y:0},coordinates:current.point,label:current.name,symbol:'수령',kind:'meeting'}]:[]
 return <>
  {current?<section className="meeting-choice-card">
   {current.point&&agreement.mine!=='accepted'&&<div className="meeting-choice-map"><Suspense fallback={<p>지도 불러오는 중…</p>}><LocationMap pins={pins} onSelect={()=>{}} title="추천 수령 장소와 참가자 출발점" center={current.point}/></Suspense></div>}
   <div className="meeting-choice-body"><small>{agreement.selected?'함께 확인할 장소':'함께 받기 좋은 곳'}</small><h2>{current.geometric?'지도 중간 지점':current.name}</h2>
    {!!current.distances.length&&<div className="meeting-choice-distances">{view.positions.map((p,i)=><span key={p.user_id}>{p.user_id===o.uid?'나':s.nickname(p.user_id)} <b>{current.distances[i]}m</b></span>)}</div>}
    {current.point&&<p className="meeting-choice-note">직선거리 기준 · 실제 보행 경로를 확인해 주세요.</p>}
    {current.geometric&&<p className="meeting-choice-note">지도에서 안전하게 만날 수 있는 곳인지 확인해 주세요.</p>}
    {o.post&&<OrderBranchNotice restaurant={o.post.restaurant} point={current.point??meetingBranchPoint(o.state)} preview={!agreement.selected}/>}
    {agreement.selected&&<p className="meeting-choice-status" role="status">{agreement.rejected?'채팅에서 다른 장소를 정하고 있어요.':agreement.complete?'모두 이 장소를 수락했어요.':agreement.mine==='accepted'?`내 수락 완료 · ${agreement.accepted}/${o.members.length}명 수락`:`장소 확인 중 · ${agreement.accepted}/${o.members.length}명 수락`}</p>}
   </div>
  </section>:<div className="meeting-choice-empty" role="status"><h2>{view.ready?'함께 갈 장소를 조율해 주세요':'출발점을 확인하고 있어요'}</h2><p>{view.ready?'모두가 400m 안에서 만날 수 있는 후보가 없어요. 채팅에서 장소를 정해 주세요.':o.mine?.location_auto_share===false?'위치를 공유하지 않아도 채팅에서 장소를 정할 수 있어요.':`출발점 확인 ${view.positions.length}/${o.members.length}명 · 위치가 모이면 추천이 표시돼요.`}</p></div>}
  {view.choices.length>0&&agreement.mine!=='accepted'&&<button type="button" className="meeting-choice-more" onClick={()=>setAlternatives(true)}>다른 장소 보기</button>}
  {alternatives&&<Modal title="다른 수령 장소" close={()=>setAlternatives(false)}><div className="meeting-alternatives">{view.choices.map(c=><button key={c.id} disabled={o.busy||!!o.state?.nearby_agreed} onClick={()=>void choose(c)}><b>{c.name}</b><small>{view.positions.map((p,i)=>`${p.user_id===o.uid?'나':s.nickname(p.user_id)} ${c.distances[i]}m`).join(' · ')}</small><span>여기서 받기 →</span></button>)}</div></Modal>}
 </>
}
