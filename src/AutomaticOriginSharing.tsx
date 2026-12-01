import {useEffect,useRef} from 'react'
import {useSharedDelivery} from './SharedDelivery'
import {useDeliveryLifecycle} from './DeliveryLifecycle'
import {useMenuDiscovery} from './MenuDiscoveryContext'
import {usePreferences} from './AppPreferences'
import {createOriginCoordinator,type AutoOriginInput} from './automaticOrigin'

export default function AutomaticOriginSharing(){
 const s=useSharedDelivery(),o=useDeliveryLifecycle(),d=useMenuDiscovery(),{currentLocation}=usePreferences()
 const uid=s.session?.user.id
 const member=s.members.find(m=>m.user_id===uid&&m.active&&m.status==='accepted')
 const post=s.rawPosts.find(p=>p.id===member?.post_id)
 const state=o.states.find(v=>v.post_id===post?.id),person=o.people.find(p=>p.post_id===post?.id&&p.user_id===uid)
 const input:AutoOriginInput={uid,postId:post?.id,accepted:!!member,active:!!post&&!['completed','cancelled'].includes(post.status),phase:state?.phase,available:o.available,busy:o.busy,enabled:person?.location_auto_share,shared:person?.latitude!=null&&person.longitude!=null?{lat:person.latitude,lng:person.longitude}:null,manual:d.manualLocation,gps:currentLocation.coordinates,locating:currentLocation.loading,locationError:currentLocation.error}
 const latest=useRef(input);latest.current=input
 const coordinator=useRef(createOriginCoordinator())
 const signature=JSON.stringify(input)
 useEffect(()=>{void coordinator.current.run(()=>latest.current,currentLocation.request,(point,id)=>o.act('origin-record',point,id)).catch(()=>{})},[signature])
 return null
}
