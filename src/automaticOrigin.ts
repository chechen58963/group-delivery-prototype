import {validPublicPickup} from './publicPickup'
type Point={lat:number;lng:number}
export type AutoOriginInput={uid?:string;postId?:string;accepted:boolean;active:boolean;phase?:string;available:boolean;busy:boolean;enabled?:boolean;shared:Point|null;manual?:Point|null;gps?:Point&{updatedAt:number}|null;locating:boolean;locationError?:string}
export function automaticOriginAction(input:AutoOriginInput,now=Date.now()):{kind:'none'}|{kind:'locate'}|{kind:'share';point:Point}{
 if(!input.uid||!input.postId||!input.accepted||!input.active||!input.available||input.busy||input.phase!=='menu'||input.enabled!==true||validPublicPickup(input.shared))return {kind:'none'}
 if(validPublicPickup(input.manual))return {kind:'share',point:input.manual!}
 if(input.locating)return {kind:'none'}
 if(validPublicPickup(input.gps)&&Number.isFinite(input.gps!.updatedAt)&&now-input.gps!.updatedAt>=0&&now-input.gps!.updatedAt<=5*60000)return {kind:'share',point:input.gps!}
 return input.locationError?{kind:'none'}:{kind:'locate'}
}

// Keep one attempt per room/source. Late promises check the latest membership and opt-out.
export function createOriginCoordinator(){
 const attempts=new Set<string>(),requests=new Set<string>()
 return {async run(get:()=>AutoOriginInput,request:()=>Promise<unknown>,share:(point:Point,postId:string)=>Promise<unknown>){
  const initial=get(),scope=`${initial.uid}:${initial.postId}`
  if(initial.enabled===false){for(const key of attempts)if(key.startsWith(scope+':'))attempts.delete(key);requests.delete(scope)}
  const action=automaticOriginAction(initial)
  if(action.kind==='locate'){
   if(requests.has(scope))return;requests.add(scope);await request();return
  }
  if(action.kind!=='share')return
  const key=`${scope}:${action.point.lat}:${action.point.lng}`
  if(attempts.has(key))return
  const latest=get(),check=automaticOriginAction(latest)
  if(`${latest.uid}:${latest.postId}`!==scope||check.kind!=='share')return
  attempts.add(key);await share(action.point,initial.postId!)
 },reset(){attempts.clear();requests.clear()}}
}
