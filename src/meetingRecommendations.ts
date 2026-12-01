import {metersBetween,pickupPlaces,type Place} from './userFlow'
import {validPublicPickup} from './publicPickup'

export const DEFERRED_MEETING='참가 후 함께 정하기'
export const hasMeeting=(name:string|null|undefined)=>!!name?.trim()&&name.trim()!==DEFERRED_MEETING
type Point={lat:number;lng:number}

// A minimax center keeps the longest walk short, including groups of 3–5.
// Pair and triple circles cover the smallest enclosing circle in a local plane.
export function balancedCenter(points:Point[]):Point|null{
 if(points.length<2||!points.every(validPublicPickup))return null
 const ref=points[0],scale=Math.cos(ref.lat*Math.PI/180)
 if(Math.abs(scale)<0.001)return null
 const xy=points.map(p=>({x:(p.lng-ref.lng)*scale,y:p.lat-ref.lat}))
 const candidates=[...xy]
 for(let i=0;i<xy.length;i++)for(let j=i+1;j<xy.length;j++){
  const a=xy[i],b=xy[j];candidates.push({x:(a.x+b.x)/2,y:(a.y+b.y)/2})
  for(let k=j+1;k<xy.length;k++){
   const c=xy[k],d=2*(a.x*(b.y-c.y)+b.x*(c.y-a.y)+c.x*(a.y-b.y))
   if(Math.abs(d)<1e-16)continue
   const aa=a.x*a.x+a.y*a.y,bb=b.x*b.x+b.y*b.y,cc=c.x*c.x+c.y*c.y
   candidates.push({x:(aa*(b.y-c.y)+bb*(c.y-a.y)+cc*(a.y-b.y))/d,y:(aa*(c.x-b.x)+bb*(a.x-c.x)+cc*(b.x-a.x))/d})
  }
 }
 return candidates.map(p=>({lat:ref.lat+p.y,lng:ref.lng+p.x/scale}))
  .sort((a,b)=>Math.max(...points.map(p=>metersBetween(p,a)))-Math.max(...points.map(p=>metersBetween(p,b))))[0]
}
export function meetingRecommendations(points:Point[],memberCount:number,places:Place[]=pickupPlaces){
 if(memberCount<2||points.length!==memberCount||!points.every(validPublicPickup))return {ready:false,center:null,candidates:[]}
 const center=balancedCenter(points)
 const candidates=places.map(p=>({...p,distances:points.map(point=>Math.ceil(metersBetween(point,p)))}))
  .filter(p=>p.distances.every(d=>d<=400))
  .sort((a,b)=>Math.max(...a.distances)-Math.max(...b.distances)||a.distances.reduce((x,y)=>x+y,0)-b.distances.reduce((x,y)=>x+y,0))
 return {ready:true,center:center&&points.every(p=>metersBetween(p,center)<=400)?center:null,candidates}
}
