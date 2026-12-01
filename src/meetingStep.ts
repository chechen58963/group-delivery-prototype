import {hasMeeting} from './meetingRecommendations'
import type {OrderState} from './DeliveryLifecycle'
export function meetingAgreement(state:OrderState|null|undefined,members:{user_id:string}[],uid?:string){
 const votes=state?.meeting_votes??{}
 const selected=hasMeeting(state?.meeting)
 const rejected=members.some(m=>votes[m.user_id]==='rejected')
 return {selected,rejected,mine:uid?votes[uid]:undefined,accepted:members.filter(m=>votes[m.user_id]==='accepted').length,
  complete:selected&&(!state?.meeting_required||members.length>=2&&!rejected&&members.every(m=>votes[m.user_id]==='accepted'))}
}
export function menuStepReady(postId:string|undefined,members:{user_id:string}[],baskets:{post_id:string;user_id:string;total:number}[]){
 return members.length>=2&&members.every(m=>baskets.some(b=>b.post_id===postId&&b.user_id===m.user_id&&b.total>0))
}
