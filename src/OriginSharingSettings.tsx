import {lazy,Suspense,useState} from 'react'
import {useDeliveryLifecycle} from './DeliveryLifecycle'
import {useMenuDiscovery} from './MenuDiscoveryContext'
import {usePreferences} from './AppPreferences'
const OriginPicker=lazy(()=>import('./MatchLocationPicker'))
export default function OriginSharingSettings({compact=false}:{compact?:boolean}){
 const o=useDeliveryLifecycle(),d=useMenuDiscovery(),{currentLocation}=usePreferences()
 const [edit,setEdit]=useState(false),[point,setPoint]=useState(d.matchLocation)
 if(!o.mine||!o.members.some(m=>m.user_id===o.uid)||['completed','cancelled'].includes(o.state?.phase??''))return null
 const enabled=o.mine.location_auto_share===true,shared=o.mine.latitude!=null&&o.mine.longitude!=null
 const phase=o.state?.phase==='menu'
 const save=async()=>{if(point&&await o.act('origin-replace',point)){d.setMatchLocation(point);setEdit(false)}}
 return <div className={`origin-sharing ${compact?'compact':''}`}>
  <div className="origin-sharing-line"><small>{enabled?(shared?'출발점 자동 공유 중':currentLocation.error?'출발 위치 확인 필요':'출발점 확인 중…'):'이 방의 출발점 공유 꺼짐'}</small><button type="button" disabled={o.busy||!phase&&!enabled} onClick={()=>void o.act(enabled?'origin-disable':'origin-enable')}>{enabled?'끄기':'다시 켜기'}</button>{phase&&<button type="button" onClick={()=>setEdit(v=>!v)}>위치 수정</button>}</div>
  {!compact&&<p className="baef-muted">이 방에서 수락된 참가자에게 출발점을 한 번 공유해요.</p>}
  {enabled&&currentLocation.error&&!shared&&<p className="baef-muted">위치 권한을 허용하거나 지도에서 출발점을 지정해 주세요.</p>}
  {edit&&phase&&<div className="origin-sharing-editor"><p>사용할 출발점을 골라 주세요.</p><button className="baef-button secondary" disabled={o.busy||currentLocation.loading||!enabled} onClick={async()=>{const p=await currentLocation.request();if(p&&await o.act('origin-replace',p)){d.setMatchLocation(null);setEdit(false)}}}>{currentLocation.loading?'위치 확인 중…':'현재 위치로 변경'}</button><Suspense fallback={<p>지도 불러오는 중…</p>}><OriginPicker point={point} onChange={setPoint}/></Suspense><button className="baef-button" disabled={!point||o.busy||!enabled} onClick={()=>void save()}>이 출발점 사용</button>{!enabled&&<p className="baef-muted">위치를 공유하려면 먼저 ‘다시 켜기’를 눌러 주세요.</p>}</div>}
 </div>
}
