type Timing={phase:string;checkout_mode?:string;platform_delivery_managed?:boolean;platform_arrived_at?:string|null;pickup_ready_at?:string|null;planned_order_at?:string|null;delivery_eta_start?:string|null;delivery_eta_end?:string|null;pickup_mode?:string;pickup_dropped_at?:string|null;arrived_at?:string|null}
export function timeLabel(value:string|null|undefined){return value?new Date(value).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}):''}
export function plannedFromNote(note:string|undefined){try{const p=JSON.parse(note??'{}');return typeof p.starts_at==='string'&&Number.isFinite(Date.parse(p.starts_at))?p.starts_at:null}catch{return null}}
export function recruitmentPlan(post: { note?: string; deadline: string; status: string }, statePlan?: string | null) {
  const fromNote = plannedFromNote(post.note)
  const planned = post.status === 'open' ? fromNote ?? statePlan : statePlan ?? fromNote
  if (!planned || !Number.isFinite(Date.parse(planned))) return null
  // Older open rooms can still carry a plan from before their last deadline renewal.
  if (post.status === 'open' && Math.floor(Date.parse(planned) / 60_000) <= Math.floor(Date.parse(post.deadline) / 60_000)) return null
  return planned
}
export function readyAt(s:Timing|null|undefined){
 if(!s||!['arrived','completed'].includes(s.phase))return null
 if(s.checkout_mode==='platform'&&s.platform_delivery_managed)return (s.pickup_mode==='contactless'?s.pickup_dropped_at:s.pickup_ready_at)??null
 return (s.pickup_mode==='contactless'?s.pickup_dropped_at:s.arrived_at)??null
}
export function etaExpired(s:Timing|null|undefined,now=Date.now()){
  return !!s&&['ordered','delivering'].includes(s.phase)&&!!s.delivery_eta_end&&now>Date.parse(s.delivery_eta_end)
}
export function timingSummary(s:Timing|null|undefined,now=Date.now()){
  if(!s)return '주문 예정 시간 확인 중'
  const ready=readyAt(s)
  if(ready)return `수령 가능 · ${timeLabel(ready)} 안내`
  if(s.phase==='completed')return '모두 수령 완료'
  if(s.phase==='arrived')return s.checkout_mode==='platform'&&s.platform_delivery_managed?'배달 도착 · 리더가 수령 준비 중':s.pickup_mode==='contactless'?'리더가 음식을 놓으면 수령할 수 있어요':'수령 준비 중'
  if(etaExpired(s,now))return s.checkout_mode==='platform'?'예상 시간이 지났어요 · 배프가 확인 중':'예상 시간이 지났어요 · 리더 확인 중'
  if(['ordered','delivering'].includes(s.phase))return s.delivery_eta_start&&s.delivery_eta_end?`도착 예상 ${timeLabel(s.delivery_eta_start)} ~ ${new Date(s.delivery_eta_end).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',hour12:false})}`:'도착 예상 시간 확인 중'
  return s.planned_order_at?`주문 예정 ${timeLabel(s.planned_order_at)}`:'모집 후 함께 주문해요'
}
export function pickupGraceDeadline(s:Timing|null|undefined,seen:string|null|undefined){
  const ready=readyAt(s)
  return ready&&seen&&Number.isFinite(Date.parse(ready))&&Number.isFinite(Date.parse(seen))?Math.max(Date.parse(ready),Date.parse(seen))+600000:null
}
export function canReportLate(s:Timing|null|undefined,seen:string|null|undefined,now=Date.now()){
  const deadline=pickupGraceDeadline(s,seen);return deadline!==null&&now>=deadline
}
