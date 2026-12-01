import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {createRequire} from 'node:module'
import path from 'node:path'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import ts from 'typescript'

const require=createRequire(import.meta.url),src=path.resolve('src')
let lifecycle,shared,discovery,calls,pushes,stateSlot
const nothing=()=>null
const mocks={
  react:{...React,useState:initial=>initial===''||initial===false?[initial,()=>{}]:[stateSlot===undefined?(stateSlot=typeof initial==='function'?initial():initial):stateSlot,value=>{stateSlot=typeof value==='function'?value(stateSlot):value}],useRef:value=>({current:value}),useEffect(){},useId:()=> 'hint'},
  './DeliveryLifecycle':{useDeliveryLifecycle:()=>lifecycle,orderDue:p=>p.food_total+p.fee-p.coupon_discount,remainingTransfer:p=>Math.max(0,p.food_total+p.fee-p.coupon_discount-p.confirmed_amount+p.refunded_amount),distanceM:()=>0,midpoint:()=>null,phaseLabel:{ordered:'주문 완료'}},
  './SharedDelivery':{useSharedDelivery:()=>shared},
  './supabase':{supabase:{}},
  './MenuDiscoveryContext':{useMenuDiscovery:()=>discovery,money:n=>n.toLocaleString('ko-KR')+'원'},
  './MenuDiscovery':{BasketEditor:nothing,SmallIcon:nothing},
  './AppPreferences':{usePreferences:()=>({currentLocation:{coordinates:null,request(){},loading:false}})},
  './WalkingRewards':{WalkingRewardDetails:nothing,WalkingRewardWallet:nothing,WalkingRewardReceipt:nothing,WalkingDepartureAction:nothing,WalkingReceiptAction:()=>React.createElement('button',{'data-receive-action':true},'내 음식 수령 완료')},
  './PickupMethod':{default:nothing,pickupAgreed:(s,m)=>s.pickup_mode!=='contactless'||m.every(p=>s.pickup_agreed_by?.includes(p.user_id))},
  './OrderTimingPanel':{default:nothing},'./PlatformPayment':{default:nothing},'./CancelOrderControl':{default:nothing},'./CheckoutChangeNotice':{default:nothing},'./MeetingEditor':{default:nothing},'./PickupTimeField':{default:nothing},'./ui/Icon':{default:nothing},
  './useNow':{useNow:()=>Date.parse('2026-12-01T09:01:00Z')},
  './uiFeedback':{ButtonHint:({reason})=>reason?React.createElement('p',{},reason):null,SaveFeedback:nothing,useSaveFeedback:()=>({status:'clean'})},
  './ui/Modal':{Modal:({title,children,close})=>React.createElement('section',{'aria-label':title},React.createElement('h2',{},title),children,React.createElement('button',{onClick:close},'닫기'))},
}
const cache=new Map()
function load(file){
  const filename=path.resolve(src,file)
  if(cache.has(filename))return cache.get(filename)
  const module={exports:{}}
  const code=ts.transpileModule(readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText
  new Function('require','module','exports',code)(name=>{
    if(name in mocks)return {__esModule:true,...mocks[name]}
    if(name.endsWith('.css'))return {}
    if(!name.startsWith('.'))return require(name)
    const target=path.resolve(path.dirname(filename),name),candidate=[target,target+'.tsx',target+'.ts'].find(p=>existsSync(p))
    return load(candidate)
  },module,module.exports)
  cache.set(filename,module.exports);return module.exports
}
const {orderPreparation}=load('orderPreparation.ts')
const {OrderDelivery,OrderReceipt,OrderProgress,OrderWorkspace,MeetingTools,OrderMenu,OrderMeeting,OrderPayment}=load('OrderScreens.tsx')
const {default:StageReview}=load('OrderStageReview.tsx')
const props={pop(){},push:screen=>pushes.push(screen)}
const render=(Component,extra={})=>renderToStaticMarkup(React.createElement(Component,{...props,...extra}))
function reset(){
 stateSlot=undefined;calls=[];pushes=[]
 const person={post_id:'room',user_id:'me',food_total:4000,fee:1500,coupon_discount:0,confirmed_amount:5500,refunded_amount:0,claimed_amount:5500,platform_paid_at:'2026-12-01T09:00:00Z',received_at:null,pickup_notice_seen_at:'2026-12-01T09:00:30Z',latitude:null,longitude:null}
 lifecycle={uid:'me',selectedId:'room',owner:true,post:{id:'room',owner_id:'me',restaurant:'더벤티',meeting:'정문',min_order:8000,status:'closed'},state:{phase:'delivering',checkout_mode:'platform',meeting:'정문',platform_accepted_at:'2026-12-01T09:00:10Z',platform_submitted_at:'2026-12-01T09:00:00Z',pickup_mode:'meet',nearby_requester:null,arrived_at:null},mine:person,orderPeople:[person,{...person,user_id:'other'}],members:[{id:1,user_id:'me',active:true},{id:2,user_id:'other',active:true}],busy:false,act:async(...args)=>{calls.push(args);return true}}
 shared={isVirtual:()=>false,nickname:id=>id==='me'?'나':'상대',members:[],setNotice(){}}
 discovery={baskets:[{post_id:'room',user_id:'me',total:4000,items:[{name:'아이스 아메리카노',quantity:2,price:2000}]}]}
}
const ready={owner:true,platform:true,virtualLeader:false,recruitmentOpen:false,ownMenuSaved:true,memberCount:2,menuCount:2,amount:8000,goal:8000,meetingReady:true,accountReady:true,contactlessAgreed:true,nearbyPending:false,nearbyRequesterIsMe:true,transferReviewPending:false}

test('a pending pickup agreement has the same guide, finalization blocker and incomplete check',()=>{
 const pending=orderPreparation({...ready,nearbyPending:true})
 assert.equal(pending.guide.title,pending.finalizeReason)
 assert.match(pending.guide.title,/상대의 수령 제안 동의/)
 assert.equal(pending.pickupReady,false)
 const accepted=orderPreparation(ready)
 assert.equal(accepted.finalizeReason,'');assert.equal(accepted.pickupReady,true)
 assert.match(accepted.guide.title,/준비를 마쳤어요/)
 for(const missing of [{ownMenuSaved:false},{memberCount:1},{menuCount:1},{amount:7000},{meetingReady:false},{contactlessAgreed:false},{accountReady:false},{transferReviewPending:true}]){
   const blocked=orderPreparation({...ready,...missing})
   assert.equal(blocked.guide.title,blocked.finalizeReason)
   assert.doesNotMatch(blocked.guide.title,/준비를 마쳤어요/)
 }
})

test('the leader arrival action is in the footer while participants wait for an arrival notice',async()=>{
 reset();let tree=OrderDelivery(props)
 assert.ok(tree.props.footer)
 assert.match(render(OrderDelivery),/<footer[^>]*>[\s\S]*음식 도착 · 수령 가능 알리기/)
 const action=React.Children.toArray(tree.props.footer.props.children)[0]
 await action.props.onClick();assert.deepEqual(calls,[['arrive']])
 lifecycle.state.platform_accepted_at=null
 tree=OrderDelivery(props);assert.match(React.Children.toArray(tree.props.footer.props.children)[0].props.disabledReason,/주문 접수/)
 lifecycle.owner=false
 assert.equal(OrderDelivery(props).props.footer,undefined)
 assert.doesNotMatch(render(OrderDelivery),/음식 도착 · 수령 가능 알리기/)
 lifecycle.owner=true;lifecycle.state.checkout_mode='leader_transfer';lifecycle.state.phase='ordered'
 assert.match(render(OrderDelivery),/배달 중으로 표시/)
 assert.ok(OrderDelivery(props).props.footer)
})

test('receipt acknowledgement describes a read notice and never claims that the person is moving',()=>{
 reset();lifecycle.owner=false;lifecycle.state.phase='arrived';lifecycle.state.arrived_at='2026-12-01T09:00:00Z'
 lifecycle.mine.pickup_notice_seen_at=null
 let html=render(OrderReceipt)
 assert.match(html,/수령 안내를 읽었어요/)
 assert.doesNotMatch(html,/移動中|이동 중|평가 단계로 이어져요/)
 lifecycle.mine.pickup_notice_seen_at='2026-12-01T09:00:30Z'
 html=render(OrderReceipt);assert.match(html,/안내 확인함 · 수령 전/)
 assert.match(html,/수령 여유 시간/)
})

test('past stages show different read-only records without invoking an order action',()=>{
 reset()
 const menu=render(StageReview,{screen:'menu',close(){}}),payment=render(StageReview,{screen:'payment',close(){}}),delivery=render(StageReview,{screen:'delivery',close(){}}),receipt=render(StageReview,{screen:'receipt',close(){}})
 assert.match(menu,/주문 메뉴 내역/);assert.match(menu,/아이스 아메리카노 2개/)
 assert.match(payment,/결제 내역/);assert.match(payment,/결제 완료/);assert.doesNotMatch(payment,/아이스 아메리카노/)
 assert.match(delivery,/배달 진행 내역/);assert.match(delivery,/가게 접수/)
 assert.match(receipt,/수령 내역/);assert.match(receipt,/안내 확인함 · 수령 전/)
 assert.deepEqual(calls,[]);assert.deepEqual(pushes,[])
 lifecycle.state.phase='completed'
 assert.match(render(OrderProgress),/>완료<\/button>/)
 assert.doesNotMatch(render(OrderProgress),/>평가<\/button>/)
})

test('workspace review opens the selected stage without changing the current stage or route',()=>{
 reset();lifecycle.state.phase='completed'
 const tree=OrderWorkspace(props),progress=React.Children.toArray(tree.props.children)[0]
 progress.props.onReview('receipt')
 const next=OrderWorkspace(props),review=React.Children.toArray(next.props.children).find(child=>child.type===StageReview)
 assert.equal(review.props.screen,'receipt')
 assert.equal(lifecycle.state.phase,'completed')
 assert.deepEqual(calls,[]);assert.deepEqual(pushes,[])
})

test('deferred meeting blocks order finalization and opens recommendations rather than a ready state',()=>{
 reset();lifecycle.state.phase='menu';lifecycle.state.meeting='참가 후 함께 정하기';lifecycle.post.status='closed';lifecycle.orderPeople[1].food_total=4000
 discovery.baskets.push({...discovery.baskets[0],user_id:'other'})
 const html=render(OrderMenu)
 assert.match(html,/수령 장소를 정해 주세요/);assert.match(html,/추천 보기/)
 assert.doesNotMatch(html,/준비를 마쳤어요/)
})
test('meeting recommendations wait for missing people without a manual share button',()=>{
 reset();lifecycle.state.phase='menu';lifecycle.state.meeting='참가 후 함께 정하기';discovery.matchLocation={lat:36.365,lng:127.345}
 lifecycle.mine.location_auto_share=true
 const tree=MeetingTools(),html=renderToStaticMarkup(tree)
 assert.doesNotMatch(html,/내 출발점 공유하고 추천받기/);assert.match(html,/출발점 확인 중/);assert.match(html,/위치 공유 대기/)
 assert.match(html,/나, 상대/)
 assert.equal(calls.length,0,'rendering never shares location or saves a meeting')
})
test('shared origins show recommendations with each person distance',()=>{
 reset();lifecycle.state.phase='menu';lifecycle.state.meeting='참가 후 함께 정하기'
 lifecycle.orderPeople.forEach((p,i)=>{p.latitude=36.3665+i*0.0002;p.longitude=127.3451})
 const html=render(MeetingTools)
 assert.match(html,/충남대 중앙도서관 앞/);assert.match(html,/나 \d+m · 상대 \d+m/)
 assert.match(html,/지도 중간 지점 선택/)
 assert.equal(calls.length,0,'recommendations do not overwrite selected place automatically')
})

const {meetingAgreement,menuStepReady}=load('meetingStep.ts')
test('new workflow renders a direct place stage after menus with six progress steps',()=>{
 reset();lifecycle.state.phase='menu';lifecycle.state.meeting_required=true;lifecycle.state.meeting='참가 후 함께 정하기'
 discovery.baskets.push({...discovery.baskets[0],user_id:'other'})
 const workspace=OrderWorkspace(props)
 assert.ok(React.Children.toArray(workspace.props.children).some(c=>c.type===OrderMeeting))
 stateSlot=undefined
 const html=render(OrderMeeting)
 assert.match(html,/어디서 함께 받을까요/);assert.match(html,/채팅에서 정하기/)
 assert.match(html,/장소/);assert.doesNotMatch(html,/모임 정보 보기/)
 assert.equal(menuStepReady('room',lifecycle.members,discovery.baskets),true)
 assert.equal(calls.length,0)
})
test('place agreement requires every current member and rejection prevents next step',()=>{
 reset();Object.assign(lifecycle.state,{meeting_required:true,meeting_revision:'revision',meeting_votes:{me:'accepted'}})
 assert.equal(meetingAgreement(lifecycle.state,lifecycle.members,'me').complete,false)
 lifecycle.state.meeting_votes.other='rejected'
 assert.equal(meetingAgreement(lifecycle.state,lifecycle.members).complete,false)
 lifecycle.state.meeting_votes.other='accepted'
 assert.equal(meetingAgreement(lifecycle.state,lifecycle.members).complete,true)
 assert.match(render(OrderMeeting),/결제로 계속/)
})
test('reject only navigates to chat when the shared decision is saved',async()=>{
 reset();Object.assign(lifecycle.state,{phase:'menu',meeting_required:true,meeting_revision:'revision',meeting_votes:{}})
 const tree=OrderMeeting(props)
 const children=React.Children.toArray(tree.props.footer.props.children)
 const reject=children.find(c=>c.type==='button'&&c.props.children==='채팅에서 정하기')
 reject.props.onClick();await new Promise(resolve=>setImmediate(resolve))
 assert.deepEqual(calls,[['meeting-reject',{expected:'revision'}]])
 assert.deepEqual(pushes,['chat'])
 calls=[];pushes=[];lifecycle.act=async()=>false
 reject.props.onClick();await new Promise(resolve=>setImmediate(resolve))
 assert.deepEqual(pushes,[])
})

test('workspace route names keep past stages enabled for completed, delivery and receipt records',()=>{
 reset()
 for(const [currentStage,index] of [['complete',5],['delivery',3],['receipt',4],['meeting',1]]){
 const tree=OrderProgress({...props,currentOnly:true,currentStage,onReview(){}})
 const buttons=React.Children.toArray(tree.props.children)
 assert.equal(buttons[index].props['aria-current'],'step')
 assert.ok(buttons.slice(0,index+1).every(b=>!b.props.disabled))
 assert.ok(buttons.slice(index+1).every(b=>b.props.disabled))
 }
})

test('withdrawn participants always see refunds even when other members reach the place stage',()=>{
 reset();Object.assign(lifecycle.state,{phase:'menu',meeting_required:true})
 shared.members=[{post_id:'room',user_id:'me',status:'withdrawn'}]
 discovery.baskets.push({...discovery.baskets[0],user_id:'other'})
 const tree=OrderWorkspace(props)
 assert.ok(React.Children.toArray(tree.props.children).some(c=>c.type===OrderPayment))
})

test('simplified place screen offers one main place and one acceptance action',async()=>{
 reset();Object.assign(lifecycle.state,{phase:'menu',meeting_required:true,meeting_revision:'revision',meeting:'참가 후 함께 정하기',meeting_lat:null,meeting_lng:null,meeting_votes:{}})
 lifecycle.orderPeople.forEach((p,i)=>{p.latitude=36.3665+i*.0002;p.longitude=127.3451;p.location_auto_share=true})
 lifecycle.mine.location_auto_share=true
 const html=render(OrderMeeting)
 assert.equal((html.match(/class="meeting-choice-card"/g)||[]).length,1)
 assert.match(html,/여기서 받기/);assert.match(html,/채팅에서 정하기/);assert.match(html,/수령 옵션/)
 assert.doesNotMatch(html,/내 출발점 공유하고 추천받기|공개 수령 장소 후보|추천 거절/)
 stateSlot=undefined
 const tree=OrderMeeting(props),primary=React.Children.toArray(tree.props.footer.props.children)[0]
 primary.props.onClick();await new Promise(r=>setImmediate(r))
 assert.equal(calls[0][0],'meeting-choose');assert.equal(calls[0][1].meeting,'충남대 중앙도서관 앞')
})


test('managed platform orders let Baef announce delivery without a real leader arrival button',()=>{
 for(const phase of ['ordered','delivering']){
  reset();lifecycle.state.platform_delivery_managed=true;lifecycle.state.phase=phase
  const html=render(OrderDelivery)
  assert.match(html,/배프가 예상 도착 시간과 배달 상태를 안내/)
  assert.doesNotMatch(html,/음식 도착 · 수령 가능 알리기|음식이 도착하면 참가자에게 알려|리더의 도착 알림을 기다려/)
  assert.equal(OrderDelivery(props).props.footer,undefined)
 }
})
test('managed arrival gives the real leader a readiness action in both delivery and receipt',async()=>{
 reset();Object.assign(lifecycle.state,{phase:'arrived',platform_delivery_managed:true,platform_arrived_at:'2026-12-01T09:00:00Z',arrived_at:'2026-12-01T09:00:00Z',pickup_ready_at:null})
 lifecycle.mine.pickup_notice_seen_at=null
 for(const Component of [OrderDelivery,OrderReceipt]){
  const html=render(Component);assert.match(html,/수령 준비 완료/)
  assert.doesNotMatch(html,/data-receive-action|수령 안내를 읽었어요|수령 여유 시간 \d/)
  const tree=Component(props),action=React.Children.toArray(tree.props.footer.props.children)[0]
  await action.props.onClick()
 }
 assert.deepEqual(calls,[['delivery-ready'],['delivery-ready']])
})
test('managed participants cannot receive, acknowledge or start a late timer before preparation',()=>{
 reset();lifecycle.owner=false
 Object.assign(lifecycle.state,{phase:'arrived',platform_delivery_managed:true,platform_arrived_at:'2026-12-01T09:00:00Z',arrived_at:'2026-12-01T09:00:00Z',pickup_ready_at:null})
 lifecycle.mine.pickup_notice_seen_at=null
 let html=render(OrderReceipt)
 assert.match(html,/리더가 수령 준비 중/)
 assert.doesNotMatch(html,/data-receive-action|수령 안내를 읽었어요|수령 지각 확인 요청|수령 여유 시간 \d/)
 lifecycle.mine.pickup_notice_seen_at='2026-12-01T09:00:30Z'
 html=render(OrderReceipt)
 assert.doesNotMatch(html,/수령 여유 시간 \d|data-receive-action/)
})
test('prepared pickup exposes acknowledgement and calculates grace from readiness, not courier arrival',()=>{
 reset();lifecycle.owner=false
 Object.assign(lifecycle.state,{phase:'arrived',platform_delivery_managed:true,platform_arrived_at:'2026-12-01T09:00:00Z',arrived_at:'2026-12-01T09:00:00Z',pickup_ready_at:'2026-12-01T09:00:50Z'})
 lifecycle.mine.pickup_notice_seen_at=null
 let html=render(OrderReceipt)
 assert.match(html,/data-receive-action/);assert.match(html,/수령 안내를 읽었어요/)
 lifecycle.mine.pickup_notice_seen_at='2026-12-01T09:00:30Z'
 html=render(OrderReceipt)
 assert.match(html,/수령 여유 시간 9분 50초/)
})
test('managed contactless pickup stays blocked until a dropoff photo is recorded',()=>{
 reset();lifecycle.owner=false
 Object.assign(lifecycle.state,{phase:'arrived',platform_delivery_managed:true,pickup_mode:'contactless',arrived_at:'2026-12-01T09:00:00Z',pickup_ready_at:'2026-12-01T09:00:20Z',pickup_dropped_at:null})
 lifecycle.mine.pickup_notice_seen_at=null
 let html=render(OrderReceipt)
 assert.doesNotMatch(html,/data-receive-action|수령 안내를 읽었어요/)
 lifecycle.state.pickup_dropped_at='2026-12-01T09:00:50Z'
 html=render(OrderReceipt)
 assert.match(html,/data-receive-action/);assert.match(html,/수령 안내를 읽었어요/)
})
test('completed managed orders do not show delivery or preparation waiting instructions',()=>{
 reset();lifecycle.owner=false;Object.assign(lifecycle.state,{phase:'completed',platform_delivery_managed:true,pickup_ready_at:null})
 for(const Component of [OrderDelivery,OrderReceipt]){
  const html=render(Component)
  assert.doesNotMatch(html,/리더의 도착 알림을 기다려|배프의 배달 도착 안내를 기다려|리더가 수령 준비 중|아직 수령 여유 시간/)
  assert.match(html,/모두 음식을 받았어요|모든 참가자가 음식을 받았어요/)
 }
})
test('legacy platform and leader-transfer arrival handling is preserved',async()=>{
 for(const mode of ['platform','leader_transfer']){
  reset();Object.assign(lifecycle.state,{checkout_mode:mode,phase:'delivering',platform_delivery_managed:false})
  assert.match(render(OrderDelivery),/음식 도착 · 수령 가능 알리기/)
  const action=React.Children.toArray(OrderDelivery(props).props.footer.props.children)[0]
  await action.props.onClick();assert.deepEqual(calls,[['arrive']])
 }
})

test('managed platform ETA panel is read-only and explains Baef progress updates',()=>{
 reset();Object.assign(lifecycle.state,{phase:'delivering',platform_delivery_managed:true,delivery_eta_start:'2026-12-01T09:01:00Z',delivery_eta_end:'2026-12-01T09:02:00Z'})
 const Panel=load('OrderTimingPanel.tsx').default
 const html=render(Panel)
 assert.match(html,/도착 예상/);assert.match(html,/배프가 예상 도착 시간과 배달 상태를 안내/)
 assert.doesNotMatch(html,/예상 도착 시간 안내하기|예상 시간 알리기/)
})
test('managed contactless leader still uploads a photo instead of using the direct readiness action',()=>{
 reset();Object.assign(lifecycle.state,{phase:'arrived',platform_delivery_managed:true,pickup_mode:'contactless',pickup_dropped_at:null,pickup_note:'봉투에 닉네임 표시',meeting:'도서관 앞'})
 const Method=load('PickupMethod.tsx').default
 const html=renderToStaticMarkup(React.createElement(Method,{receipt:true}))
 assert.match(html,/type="file"/);assert.match(html,/음식을 놓고 수령 준비 완료/)
 assert.match(html,/disabled=""[^>]*>음식을 놓고 수령 준비 완료/)
})
