import {meetingRecommendations,hasMeeting} from './meetingRecommendations'
import {metersBetween} from './userFlow'
type Point={lat:number;lng:number}
type Person={user_id:string;latitude:number|null;longitude:number|null}
export type MeetingChoice={id:string;name:string;point:Point|null;distances:number[];geometric?:boolean}
export function meetingChoiceView(state:{meeting:string;meeting_lat:number|null;meeting_lng:number|null}|undefined,people:Person[],members:{user_id:string}[]){
 const positions=people.filter(p=>p.latitude!=null&&p.longitude!=null&&members.some(m=>m.user_id===p.user_id))
 const points=positions.map(p=>({lat:p.latitude!,lng:p.longitude!}))
 const result=meetingRecommendations(points,members.length)
 const choices:MeetingChoice[]=result.candidates.map(p=>({id:p.id,name:p.name,point:{lat:p.lat,lng:p.lng},distances:p.distances}))
 if(result.center)choices.push({id:'middle',name:'지도 중간 지점',point:result.center,geometric:true,distances:points.map(p=>Math.ceil(metersBetween(p,result.center!)))})
 const selected=hasMeeting(state?.meeting)
 const chosenPoint=state?.meeting_lat!=null&&state.meeting_lng!=null?{lat:state.meeting_lat,lng:state.meeting_lng}:null
 const current:MeetingChoice|null=selected?{id:'selected',name:state!.meeting,point:chosenPoint,distances:chosenPoint?points.map(p=>Math.ceil(metersBetween(p,chosenPoint))):[],geometric:state!.meeting.startsWith('중간 지점')}:choices[0]??null
 return {positions,ready:result.ready,current,choices:choices.filter(c=>selected?c.name!==state?.meeting&&!(c.point?.lat===chosenPoint?.lat&&c.point?.lng===chosenPoint?.lng):c.id!==current?.id).slice(0,3)}
}
