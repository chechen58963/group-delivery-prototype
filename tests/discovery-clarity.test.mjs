import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import ts from 'typescript'

const require=createRequire(import.meta.url)
function compile(file,imports={}){
 const m={exports:{}}
 const code=ts.transpileModule(readFileSync(new URL('../src/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText
 new Function('require','module','exports',code)(id=>id in imports?imports[id]:id==='react'||id.startsWith('react/')?require(id):{default:()=>null},m,m.exports)
 return m.exports
}
const clarity=compile('discoveryClarity.ts')
const now=Date.parse('2026-12-01T09:00:00Z')
const iso=delta=>new Date(now+delta).toISOString()
const settle=()=>new Promise(resolve=>setImmediate(resolve))
const words=node=>typeof node==='string'||typeof node==='number'?String(node):React.Children.toArray(node?.props?.children).map(words).join('')
const nodes=(node,match)=>!node||typeof node!=='object'?[]:[...(match(node)?[node]:[]),...React.Children.toArray(node.props?.children).flatMap(n=>nodes(n,match))]

function setup(file,initial=[]){
 const slots=[...initial],calls=[],prompts=[{store:'더벤티',ids:['alert'],createdAt:iso(-1000),unread:true,count:2}]
 let hook=0
 const react={...React,useEffect(){},useState(value){const i=hook++;if(!(i in slots))slots[i]=typeof value==='function'?value():value;return[slots[i],v=>{slots[i]=typeof v==='function'?v(slots[i]):v}]},useRef(value){const i=hook++;return slots[i]??(slots[i]={current:value})}}
 const intent={wish_store:'더벤티',wish_menu_id:1,wish_quantity:2,flexibility:'brand',ready_until:iso(4*60000),ends_at:iso(4*60000)}
 const d={suggestionsReady:true,suggestions:[],alerts:[],matches:[],saving:false,loading:false,intent,catalog:[{store_name:'더벤티',menus:[{id:1,name:'아메리카노',price:2000}]}],matchLocation:{lat:36.3621,lng:127.3444},area:'front',readAlerts:async ids=>{calls.push(['read',ids]);return true},startSuggestedOrder:async offer=>{calls.push(['start',offer]);return true},startMatchingRoom:store=>calls.push(['old-start',store]),refresh:()=>calls.push(['refresh']),saveOrderWish:async wish=>{calls.push(['save',wish]);return true},setArea:area=>calls.push(['area',area]),setMatchLocation:point=>calls.push(['origin',point])}
 const shared={session:{user:{id:'me'}},active:false,notifications:[],deleteNotifications(){},readAllNotifications(){}}
 const imports={react,'./discoveryClarity':clarity,'./MenuDiscoveryContext':{useMenuDiscovery:()=>d,areaName:()=> '충남대 정문',money:n=>n.toLocaleString()+'원',PICKUP_AREAS:[{id:'front',name:'충남대 정문',detail:'정문'},{id:'back',name:'충남대 후문',detail:'후문'}]},'./SharedDelivery':{useSharedDelivery:()=>shared},'./AppPreferences':{usePreferences:()=>({currentLocation:{loading:false,error:'지도에서 직접 입력해 주세요.',request(){throw new Error('not requested')}}})},'./matchPrompts':{matchPrompts:()=>prompts},'./storeNames':{displayStoreName:v=>v},'./userFlow':{originName:()=> '출발 위치 미설정'},'./uiFeedback':{relativeDateTime:v=>v},'./useNow':{useNow:()=>now}}
 const exports=compile(file,imports)
 function draw(Component,props={}){hook=0;return Component(props)}
 return{d,shared,calls,prompts,exports,draw}
}

test('ready matching stops at the actual five-minute preparation boundary and stale offers cannot open',()=>{
 const fifteen={ready_until:iso(15*60000),ends_at:iso(15*60000)}
 assert.equal(clarity.readyMatchingWindow(fifteen,now).seconds,600)
 assert.equal(clarity.readyMatchingWindow(fifteen,now+10*60000).state,'preparing')
 assert.equal(clarity.readyMatchingWindow(fifteen,now+15*60000).state,'expired')
 assert.equal(clarity.matchingOfferAvailable({expires_at:iso(5*60000)},now),false)
 assert.equal(clarity.matchingOfferAvailable({expires_at:iso(5*60000+1)},now),true)
})

test('an expired matching alert explains the failure without reading it or navigating away',async()=>{
 const app=setup('MenuDiscovery.tsx'),{MenuAlerts}=app.exports
 const props={close:()=>app.calls.push(['close']),push:route=>app.calls.push(['push',route])}
 let tree=app.draw(MenuAlerts,props)
 nodes(tree,n=>n.type==='button'&&words(n).includes('함께 주문할 배프'))[0].props.onClick()
 await settle();tree=app.draw(MenuAlerts,props)
 assert.match(words(tree),/만료됐거나 상대의 조건이 바뀌었어요/)
 assert.match(words(tree),/최신 조합 보기/)
 assert.deepEqual(app.calls,[])
})

test('an available match is prepared before its alert is read and the order screen is opened',async()=>{
 const app=setup('MenuDiscovery.tsx'),{MenuAlerts}=app.exports
 app.d.suggestions=[{store:'더벤티',expires_at:new Date(Date.now()+600000).toISOString()}]
 const tree=app.draw(MenuAlerts,{close:()=>app.calls.push(['close']),push:route=>app.calls.push(['push',route])})
 nodes(tree,n=>n.type==='button'&&words(n).includes('함께 주문할 배프'))[0].props.onClick()
 await settle()
 assert.deepEqual(app.calls.map(c=>c[0]),['start','read','close','push'])
})

test('renewing the same valid wish is guarded against double clicks and a failed renewal retains the original conditions',async()=>{
 const app=setup('OrderSuggestionsPanel.tsx'),Panel=app.exports.default
 let resolve
 app.d.saveOrderWish=wish=>{app.calls.push(['save',wish]);return new Promise(r=>{resolve=r})}
 let tree=app.draw(Panel)
 assert.doesNotMatch(words(tree),/지금 주문 가능/)
 const button=nodes(tree,n=>n.type==='button'&&words(n).includes('같은 조건으로 10분'))[0]
 button.props.onClick();button.props.onClick()
 assert.equal(app.calls.length,1)
 assert.deepEqual(app.calls[0][1],{store:'더벤티',menu:1,quantity:2,flexibility:'brand',ready:true})
 resolve(false);await settle();tree=app.draw(Panel)
 assert.match(words(tree),/다시 찾기를 시작하지 못했어요/)
 assert.equal(app.d.intent.wish_quantity,2)
 assert.equal(app.d.intent.ready_until,iso(4*60000))
})

test('location setup labels the independent origin and alert region and area selection never moves the origin',()=>{
 const app=setup('MenuDiscovery.tsx',[true,false,null,'',false]),{LocationChoice}=app.exports
 const tree=app.draw(LocationChoice),html=renderToStaticMarkup(tree)
 assert.match(html,/거리 계산에 쓸 내 출발점/)
 assert.match(html,/메뉴 알림 지역/)
 assert.match(html,/선택 즉시 적용/)
 assert.match(html,/>닫기<\/button>/)
 assert.doesNotMatch(html,/설정 완료/)
 nodes(tree,n=>n.type==='button'&&n.props.className?.includes('baef-area-option')&&words(n).includes('후문'))[0].props.onClick()
 assert.deepEqual(app.calls,[['area','back']])
})

test('notification types follow the actual action rather than words quoted inside chat or pickup proposals',()=>{
 assert.equal(clarity.orderNotificationKind('menu','내 근처 수령 제안이 왔어요').icon,'pin')
 assert.equal(clarity.orderNotificationKind('chat','새 채팅: 결제나 수령은 어떻게 하나요?').label,'채팅')
 assert.equal(clarity.orderNotificationKind('complete','모든 사람 수령 완료').label,'거래 완료')
 assert.equal(clarity.orderNotificationKind('payment','환불 완료').label,'취소·환불')
 assert.equal(clarity.orderNotificationKind('applicants','새 참가 신청').label,'참가')
})
