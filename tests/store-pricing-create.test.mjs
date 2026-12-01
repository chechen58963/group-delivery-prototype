import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import ts from 'typescript'

const require=createRequire(import.meta.url)
function compile(file,imports={}){
 const module={exports:{}}
 const code=ts.transpileModule(readFileSync(new URL('../src/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText
 new Function('require','module','exports',code)(id=>id in imports?imports[id]:id==='react'||id.startsWith('react/')?require(id):{__esModule:true,default:()=>null},module,module.exports)
 return module.exports
}
const timing=compile('pickupTime.ts')
const helpers=compile('discoveryHelpers.ts',{'./pickupTime':timing})
const pricing=compile('storePricing.ts')
const words=node=>typeof node==='string'||typeof node==='number'?String(node):React.Children.toArray(node?.props?.children).map(words).join('')
const nodes=(node,match)=>!node||typeof node!=='object'?[]:[...(match(node)?[node]:[]),...React.Children.toArray(node.props?.children).flatMap(n=>nodes(n,match))]
const settle=()=>new Promise(resolve=>setImmediate(resolve))

function environment(joining=false){
 let slots=[],cursor=0
 const calls=[]
 const store={store_name:'이디야커피 충대정문점',menu_key:'coffee',goal_amount:8000,delivery_base_fee:2500,menus:[{id:1,name:'아메리카노',price:3200}]}
 const planned=new Date(Date.now()+45*60000),day=timing.pickupDay(planned),clock=`${String(planned.getHours()).padStart(2,'0')}:${String(planned.getMinutes()).padStart(2,'0')}`
 const saved={quantities:{1:1},goal:'999999',fee:'99999',maxMembers:2,meeting:'참가 후 장소 결정',note:'메모 보존',deliveryDay:day,deliveryClock:clock,deadline:timing.recruitmentDeadline(planned),publicPoint:null}
 const room={id:'room',restaurant:store.store_name,status:'open',delivery_fee:4200,min_order:8000,max_members:2,member_count:1,deadline:new Date(Date.now()+600000).toISOString()}
 const d={day:0,hour:planned.getHours(),area:'cnu-main',storeDrafts:{current:new Map([[`me:이디야커피:${joining?'room':'new'}`,saved]])},catalog:[store],matchLocation:null,menuOptionsReady:true,persistDraft(){},saveBasket:async(id,items)=>{calls.push(['basket',id,items]);return true},invite:async id=>{calls.push(['invite',id]);return true}}
 const s={session:{user:{id:'me'}},rawPosts:[room],posts:[],active:false,busy:false,act:async(...args)=>{calls.push(args);return args[0]==='create'?'created':'room'},setNotice(){},selectPost(){},numberFor:()=>1}
 const react={...React,useEffect(){},useState(initial){const id=cursor++;if(!(id in slots))slots[id]=typeof initial==='function'?initial():initial;return[slots[id],value=>{slots[id]=typeof value==='function'?value(slots[id]):value}]},useRef(value){const id=cursor++;return slots[id]??(slots[id]={current:value})}}
 const imports={react,'./campus':{CAMPUS_STORES:[]},'./foodPhotos':{foodPhotoSource:()=>null},'./WalkingRewards':{LeaderRewardBenefit:()=>null},'./OrderGuide':{OrderRouteSteps:()=>null},'./storePricing':pricing,'./SharedDelivery':{useSharedDelivery:()=>s},'./DeliveryLifecycle':{useDeliveryLifecycle:()=>({states:[]})},'./MenuDiscoveryContext':{useMenuDiscovery:()=>d,money:n=>n.toLocaleString('ko-KR')+'원',FOOD_CHOICES:[{id:'coffee',name:'커피'}]},'./storeNames':{displayStoreName:()=> '이디야커피'},'./discoverySelection':{storeRecruitments:()=>[],restorePickupConfirmation:value=>value},'./useNow':{useNow:()=>Date.now()},'./pickupTime':timing,'./discoveryHelpers':helpers,'./uiFeedback':{relativeDateTime:()=> '주문 예정 시간',ButtonHint:()=>null},'./meetingRecommendations':{DEFERRED_MEETING:'참가 후 장소 결정'},'./menuSelection':{menuSubtotal:(menus,quantities)=>menus.reduce((sum,item)=>sum+item.price*(quantities[item.id]??0),0),menuChoices:(menus,quantities)=>menus.filter(item=>quantities[item.id]).map(item=>({...item,quantity:quantities[item.id]})),menuOptionReason:()=>''}}
 const {StoreSheet}=compile('MenuDiscovery.tsx',imports)
 const props={store,intent:'create',...(joining?{targetPostId:'room'}:{}),close(){},push(){}}
 const draw=component=>{cursor=0;return component(props)}
 const internal=draw(StoreSheet).type;slots=[]
 return {store,room,s,d,calls,draw:()=>draw(internal)}
}

test('new recruitment shows read-only store terms and ignores manually edited draft amounts',()=>{
 const app=environment()
 let tree=app.draw()
 nodes(tree,n=>n.type==='button'&&words(n)==='모집 조건 확인')[0].props.onClick()
 tree=app.draw()
 const html=renderToStaticMarkup(tree)
 assert.match(html,/가게 기준으로 자동 적용해요/)
 assert.match(html,/최소주문금액/);assert.match(html,/8,000원/);assert.match(html,/총 2,500원/)
 assert.match(html,/수령 장소를 정하면 가까운 주문 지점과 배달비를 다시 확인/)
 assert.doesNotMatch(html,/999,999원|99,999원|type="number"|목표 주문금액|총 배달비<.*input/)
 assert.match(html,/모집 인원 \(나 포함\)/);assert.match(html,/메모 보존/)
})

test('create submits current catalog prices even if restored draft and catalog later disagree',async()=>{
 const app=environment()
 let tree=app.draw()
 nodes(tree,n=>n.type==='button'&&words(n)==='모집 조건 확인')[0].props.onClick()
 app.store.goal_amount=9000;app.store.delivery_base_fee=2800
 tree=app.draw()
 nodes(tree,n=>n.type==='button'&&words(n)==='이 조건으로 모집 시작')[0].props.onClick()
 await settle()
 const created=app.calls.find(c=>c[0]==='create')
 assert.equal(created[1],null)
 assert.equal(created[2].min_order,9000);assert.equal(created[2].delivery_fee,2800)
 assert.equal(created[2].max_members,2)
 assert.ok(app.calls.some(c=>c[0]==='basket'&&c[1]==='created'))
})

test('applying to an existing recruitment retains that room delivery fee and sends no replacement amount',async()=>{
 const app=environment(true),tree=app.draw()
 const html=renderToStaticMarkup(tree)
 assert.match(html,/배달비.*2,100원/)
 assert.doesNotMatch(html,/가게 기준으로 자동 적용해요|999,999원|99,999원/)
 nodes(tree,n=>n.type==='button'&&words(n)==='이 메뉴로 참가 신청')[0].props.onClick()
 await settle()
 assert.deepEqual(app.calls[0],['apply','room',{}])
})
