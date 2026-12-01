import type {IconName} from './ui/Icon'

export const ORDER_PREPARATION_MS=5*60*1000
export function matchingOfferAvailable(offer:{expires_at:string}|undefined,now=Date.now()){
 return !!offer&&Number.isFinite(Date.parse(offer.expires_at))&&Date.parse(offer.expires_at)>now+ORDER_PREPARATION_MS
}
export function readyMatchingWindow(intent:{ready_until?:string|null;ends_at:string}|null|undefined,now=Date.now()){
 if(!intent?.ready_until)return null
 const end=Math.min(Date.parse(intent.ready_until),Date.parse(intent.ends_at))
 if(!Number.isFinite(end))return null
 const seconds=Math.max(0,Math.ceil((end-ORDER_PREPARATION_MS-now)/1000))
 return {seconds,state:seconds>0?'matching':end>now?'preparing':'expired',label:seconds>0?`조합 찾기 ${Math.floor(seconds/60)}분 ${String(seconds%60).padStart(2,'0')}초 남음`:end>now?'조합 찾기 종료 · 주문 준비 시간':'조합 찾기 종료'} as const
}
export function orderNotificationKind(target:string,text:string):{label:string;icon:IconName}{
 if(target==='chat')return {label:'채팅',icon:'chat'}
 if(target==='complete'||target==='rating')return {label:'거래 완료',icon:'check'}
 if(text.includes('환불')||text.includes('취소'))return {label:'취소·환불',icon:'wallet'}
 if(target==='applicants'||text.includes('참가 신청')||text.includes('수락')||text.includes('거절'))return {label:'참가',icon:'users'}
 if(target==='payment'||text.includes('결제')||text.includes('입금'))return {label:'결제',icon:'wallet'}
 if(target==='menu'&&(text.includes('장소')||text.includes('근처')||text.includes('비대면')))return {label:'장소·수령 제안',icon:'pin'}
 if(target==='receipt'||text.includes('수령'))return {label:'수령',icon:'bag'}
 if(target==='delivery')return {label:'배달',icon:'bag'}
 return {label:'주문 안내',icon:'bell'}
}
export function orderHistoryDate(state:{platform_submitted_at?:string|null}|undefined,member:{created_at?:string}|undefined,deadline:string){
 const candidates=[{label:'주문',value:state?.platform_submitted_at},{label:'신청',value:member?.created_at},{label:'모집 마감',value:deadline}]
 return candidates.find(v=>v.value&&Number.isFinite(Date.parse(v.value)))??{label:'날짜',value:null}
}
