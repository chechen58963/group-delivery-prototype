import {displayStoreName} from './storeNames'
import {metersBetween,pickupPlaces} from './userFlow'
import {validPublicPickup} from './publicPickup'
type Point={lat:number;lng:number}
export type OrderBranch={name:string;lat:number;lng:number}
// Prototype branch fixtures approved by the user; not a live merchant directory.
const branchNames:Record<string,string[]>={
 '메가MGC커피':['대전충남대정문점','대전궁동점','대전충남대후문점'],
 '컴포즈커피':['대전충남대점','대전궁동로데오점','대전충남대후문점'],
 '이디야커피':['충대정문점','대전궁동점','충남대후문점'],
 '써브웨이':['대전충남대정문점','대전궁동점','대전충남대후문점'],
 '맘스터치':['충남대점','궁동로데오점','충남대후문점'],
 '빽다방':['대전충남대점','대전궁동점','대전충남대후문점'],
 '롯데리아':['대전충남대점','대전궁동점','대전유성점'],
 '더벤티':['충남대정문점','대전궁동점','충남대후문점'],
}
const branchLocations=[{lat:36.3617,lng:127.3454},{lat:36.3639,lng:127.3501},{lat:36.3705,lng:127.3481}]
export function orderBranches(restaurant:string):OrderBranch[]{
 const brand=displayStoreName(restaurant)
 return (branchNames[brand]??[]).map((name,i)=>({name:`${brand} ${name}`,...branchLocations[i]}))
}
export function nearestOrderBranch(restaurant:string,point:Point|null|undefined,branches=orderBranches(restaurant)){
 if(!validPublicPickup(point))return null
 const nearest=branches.filter(validPublicPickup).map(branch=>({...branch,distance:Math.ceil(metersBetween(point!,branch))})).sort((a,b)=>a.distance-b.distance||a.name.localeCompare(b.name))[0]
 return nearest&&nearest.distance<=5000?nearest:null
}
export function meetingBranchPoint(state:{meeting?:string;meeting_lat?:number|null;meeting_lng?:number|null}|null|undefined):Point|null{
 const explicit=state?.meeting_lat!=null&&state.meeting_lng!=null?{lat:state.meeting_lat,lng:state.meeting_lng}:null
 if(validPublicPickup(explicit))return explicit
 const place=pickupPlaces.find(p=>p.name===state?.meeting?.trim())
 return place?{lat:place.lat,lng:place.lng}:null
}
