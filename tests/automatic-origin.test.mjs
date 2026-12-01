import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const cache=new Map()
function load(file){if(cache.has(file))return cache.get(file);const m={exports:{}};new Function('require','module','exports',ts.transpileModule(readFileSync('src/'+file+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(id=>load(id.slice(2)),m,m.exports);cache.set(file,m.exports);return m.exports}
const {automaticOriginAction,createOriginCoordinator}=load('automaticOrigin')
const {meetingChoiceView}=load('meetingChoice')
const now=Date.now(),point={lat:36.3665,lng:127.3451}
const base={uid:'me',postId:'room',accepted:true,active:true,phase:'menu',available:true,busy:false,enabled:true,shared:null,manual:point,gps:null,locating:false,locationError:''}
test('automatic sharing is restricted to active accepted members during preparation',()=>{
 for(const override of [{uid:undefined},{accepted:false},{active:false},{phase:'completed'},{phase:'payment'},{available:false},{busy:true},{enabled:false},{enabled:undefined},{shared:point}])assert.equal(automaticOriginAction({...base,...override},now).kind,'none')
 assert.equal(automaticOriginAction(base,now).kind,'share')
})
test('manual origin takes precedence while stale GPS or a denied permission is never silently reused',()=>{
 assert.deepEqual(automaticOriginAction({...base,gps:{lat:0,lng:0,updatedAt:now}},now).point,point)
 assert.equal(automaticOriginAction({...base,manual:null,gps:{...point,updatedAt:now-600000}},now).kind,'locate')
 assert.equal(automaticOriginAction({...base,manual:null,locationError:'denied'},now).kind,'none')
 assert.equal(automaticOriginAction({...base,manual:null,gps:{...point,updatedAt:now},locating:true},now).kind,'none')
 assert.equal(automaticOriginAction({...base,manual:null,gps:{...point,updatedAt:now}},now).kind,'share')
})
test('repeated renders and failed requests do not repeatedly submit the same origin',async()=>{
 const c=createOriginCoordinator(),calls=[]
 const share=async(p,id)=>{calls.push([p,id]);return false}
 await c.run(()=>base,async()=>{},share);await c.run(()=>base,async()=>{},share)
 assert.equal(calls.length,1)
 await c.run(()=>({...base,postId:'another'}),async()=>{},share);assert.equal(calls.length,2)
})
test('GPS resolving after leaving a room or opting out does not transmit its result',async()=>{
 const c=createOriginCoordinator(),calls=[];let resolve,input={...base,manual:null}
 const pending=c.run(()=>input,()=>new Promise(r=>resolve=r),async()=>calls.push('share'))
 input={...input,accepted:false};resolve(point);await pending
 await c.run(()=>input,async()=>{},async()=>calls.push('share'))
 assert.deepEqual(calls,[])
 input={...base,enabled:false};await c.run(()=>input,async()=>{},async()=>calls.push('share'))
 assert.deepEqual(calls,[])
})
test('turning sharing back on permits one new attempt for the same room and origin',async()=>{
 const c=createOriginCoordinator();let calls=0;const share=async()=>calls++
 await c.run(()=>base,async()=>{},share)
 await c.run(()=>({...base,enabled:false}),async()=>{},share)
 await c.run(()=>base,async()=>{},share);assert.equal(calls,2)
})
test('a single main recommendation is separate from alternatives and remains selected across new origins',()=>{
 const people=[{user_id:'me',latitude:point.lat,longitude:point.lng},{user_id:'other',latitude:point.lat+.0002,longitude:point.lng}]
 const members=people.map(p=>({user_id:p.user_id}))
 let view=meetingChoiceView(undefined,people,members)
 assert.equal(view.current.name,'충남대 중앙도서관 앞')
 assert.ok(view.choices.every(c=>c.id!==view.current.id))
 view=meetingChoiceView({meeting:'채팅에서 정한 곳',meeting_lat:null,meeting_lng:null},people,members)
 assert.equal(view.current.name,'채팅에서 정한 곳');assert.equal(view.current.point,null)
 assert.equal(meetingChoiceView(undefined,[people[0]],members).current,null)
})

test('production sharing component targets the accepted active room even while history is selected',async()=>{
 const calls=[],shared={session:{user:{id:'me'}},members:[{user_id:'me',post_id:'old',active:false,status:'accepted'},{user_id:'me',post_id:'pending',active:true,status:'pending'},{user_id:'me',post_id:'active',active:true,status:'accepted'}],rawPosts:[{id:'old',status:'completed'},{id:'pending',status:'open'},{id:'active',status:'open'}]}
 const life={available:true,busy:false,selectedId:'old',states:[{post_id:'old',phase:'completed'},{post_id:'active',phase:'menu'}],people:[{post_id:'active',user_id:'me',latitude:null,longitude:null,location_auto_share:true}],act:async(...args)=>calls.push(args)}
 const m={exports:{}},imports={react:{useEffect:cb=>cb(),useRef:value=>({current:value})},'./automaticOrigin':{createOriginCoordinator},'./SharedDelivery':{useSharedDelivery:()=>shared},'./DeliveryLifecycle':{useDeliveryLifecycle:()=>life},'./MenuDiscoveryContext':{useMenuDiscovery:()=>({manualLocation:point})},'./AppPreferences':{usePreferences:()=>({currentLocation:{coordinates:null,loading:false,error:'',request:async()=>null}})}}
 new Function('require','module','exports',ts.transpileModule(readFileSync('src/AutomaticOriginSharing.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(id=>imports[id],m,m.exports)
 m.exports.default();await new Promise(r=>setImmediate(r))
 assert.deepEqual(calls,[['origin-record',point,'active']])
 calls.length=0;shared.members[2].status='pending';m.exports.default();await new Promise(r=>setImmediate(r));assert.deepEqual(calls,[])
})
