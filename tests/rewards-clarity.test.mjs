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
 const code=ts.transpileModule(readFileSync(new URL('../src/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText
 new Function('require','module','exports',code)(id=>id in imports?imports[id]:id.endsWith('.css')?{}:require(id),module,module.exports)
 return module.exports
}
const render=component=>renderToStaticMarkup(React.createElement(component))
const pointInfo=compile('pointProductInfo.ts')
let walking,lifecycle,starts,stops
const {WalkingRewardDetails,WalkingDepartureAction}=compile('WalkingRewards.tsx',{
 react:{...React,useContext:()=>walking},'./supabase':{supabase:{}},
 './SharedDelivery':{useSharedDelivery:()=>({session:{user:{id:'me'}},rawPosts:[],isVirtual:()=>false})},
 './DeliveryLifecycle':{useDeliveryLifecycle:()=>lifecycle},'./orderTiming':compile('orderTiming.ts',{}),'./useGpsWalk':{},
 './walkRewards':compile('walkRewards.ts'),'./storeNames':compile('storeNames.ts'),
 './uiFeedback':{relativeDateTime:v=>v},
})
function resetWalk(){
 starts=[];stops=0
 walking={rewards:[],ready:true,busy:false,error:'',policyReady:true,wallet:{today_earned:0},gps:{record:null,recording:false,status:'idle',message:'',start:id=>starts.push(id),stop:()=>{stops++;return 0}}}
 lifecycle={post:{id:'room'},uid:'me',selectedId:'room',members:[{user_id:'me'}],mine:{received_at:null},state:{phase:'delivering'}}
}
function nodes(node,predicate){return!node||typeof node!=='object'?[]:[...(predicate(node)?[node]:[]),...React.Children.toArray(node.props?.children).flatMap(child=>nodes(child,predicate))]}
function textOf(node){return typeof node==='string'||typeof node==='number'?String(node):React.Children.toArray(node?.props?.children).map(textOf).join('')}

test('the collapsed summary does not claim GPS recording before an explicit start or from another room',()=>{
 resetWalk()
 assert.match(render(WalkingRewardDetails),/이동 기록 시작 전/)
 assert.doesNotMatch(render(WalkingRewardDetails),/GPS 자동 기록|GPS 기록 중/)
 walking.gps.record={post:'another-room',meters:50};walking.gps.recording=true;walking.gps.status='recording'
 assert.match(render(WalkingRewardDetails),/이동 기록 시작 전/)
 assert.equal(starts.length,0)
})

test('summary distinguishes locating, paused and actual accepted GPS recording',()=>{
 resetWalk();walking.gps.record={post:'room',meters:20}
 walking.gps.status='paused';assert.match(render(WalkingRewardDetails),/이동 기록 일시 중지/)
 walking.gps.status='locating';walking.gps.recording=true;assert.match(render(WalkingRewardDetails),/GPS 위치 확인 중/)
 assert.doesNotMatch(render(WalkingRewardDetails),/GPS 기록 중/)
 walking.gps.status='recording';assert.match(render(WalkingRewardDetails),/GPS 기록 중/)
})

test('the delivery departure shortcut starts only on click and supports stopping or resuming the current room',()=>{
 resetWalk()
 let button=nodes(WalkingDepartureAction(),n=>n.type==='button')[0]
 assert.equal(starts.length,0);assert.match(textOf(button),/수령하러 출발 · GPS 기록/)
 button.props.onClick();assert.deepEqual(starts,['room'])
 walking.gps.record={post:'room',meters:25};walking.gps.recording=true;walking.gps.status='recording'
 button=nodes(WalkingDepartureAction(),n=>n.type==='button')[0];button.props.onClick();assert.equal(stops,1)
 walking.gps.recording=false;walking.gps.status='paused'
 button=nodes(WalkingDepartureAction(),n=>n.type==='button')[0];assert.match(textOf(button),/이어서 이동 기록/)
 button.props.onClick();assert.deepEqual(starts,['room','room'])
})

test('nearby requesters, completed receipts and capped recordings cannot start reward recording',()=>{
 resetWalk();lifecycle.state.nearby_agreed=true;lifecycle.state.nearby_requester='me'
 assert.match(render(WalkingDepartureAction),/이동 기록은 0m/)
 assert.equal(nodes(WalkingDepartureAction(),n=>n.type==='button').length,0)
 lifecycle.state.nearby_agreed=false;walking.gps.record={post:'room',meters:400}
 assert.equal(nodes(WalkingDepartureAction(),n=>n.type==='button').length,0)
 lifecycle.mine.received_at='2026-12-01T01:00:00Z';assert.equal(WalkingDepartureAction(),null)
 assert.equal(starts.length,0)
})

const product={id:'convenience',name:'편의점 모바일 상품권 1,000원',category:'상품권',description:'가까운 편의점에서 즐기는 작은 보상.',price:1000,symbol:'gift'}
const unknown={...product,id:'small-snack',name:'작은 간식 교환권',category:'간식',price:200}
const {PointProductTerms}=compile('PointsShop.tsx',{'./supabase':{supabase:{}},'./uiFeedback':{relativeDateTime:v=>v},'./pointProductInfo':pointInfo})

test('product terms explain debit, pending issuance, cancellation and unknown provider details before a request',()=>{
 const html=renderToStaticMarkup(React.createElement(PointProductTerms,{product}))
 assert.match(html,/교환 신청/);assert.match(html,/발급 대기/);assert.match(html,/발급 후 사용/)
 assert.match(html,/1,000P가 먼저 차감/);assert.match(html,/신청 취소/)
 assert.match(html,/사용처가 등록되지/);assert.match(html,/유효기간이 등록되지/)
 assert.match(html,/발급 예정 시간은 아직 정해지지/)
 assert.doesNotMatch(html,/즉시 발급|CU|GS25|30일|90일/)
})

test('an unspecified snack cannot be exchanged while concrete catalogue benefits retain their amount',()=>{
 const html=renderToStaticMarkup(React.createElement(PointProductTerms,{product:unknown}))
 assert.match(html,/상품 안내 준비 중/);assert.match(html,/포인트는 차감되지/)
 assert.equal(pointInfo.pointProductInfo(unknown).prepared,false)
 assert.equal(pointInfo.pointProductInfo(product).prepared,true)
 assert.equal(pointInfo.pointProductInfo({...product,name:'전기자전거 이용료 1,000원 할인권'}).benefit,'1,000원 할인')
})

const settle=()=>new Promise(resolve=>setImmediate(resolve))
function shopSetup(){
 const slots=[],effects=[],calls=[];let hook=0,changed=false,tree
 const react={...React,
  useState(initial){const i=hook++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return[slots[i],value=>{const next=typeof value==='function'?value(slots[i]):value;if(!Object.is(next,slots[i])){slots[i]=next;changed=true}}]},
  useRef(value){const i=hook++;return slots[i]??(slots[i]={current:value})},
  useEffect(effect,deps){const i=hook++,old=slots[i];if(!old||deps.some((value,j)=>!Object.is(value,old.deps[j])))effects.push(()=>{old?.cleanup?.();slots[i]={deps,cleanup:effect()}})},
 }
 const order={id:'old-request',product_name:unknown.name,cost:200,status:'requested',voucher_code:null,created_at:'2026-12-01T00:00:00Z'}
 const supabase={from(table){const q={select(){return q},order(){return Promise.resolve({data:table==='gd_point_products'?[unknown,product]:[order],error:null})}};return q},async rpc(name,args){calls.push({name,args});return{name,data:name==='gd_point_wallet'?[{balance:1000}]:'id',error:null}}}
 const {default:Shop}=compile('PointsShop.tsx',{react,'./supabase':{supabase},'./uiFeedback':{relativeDateTime:v=>v},'./pointProductInfo':pointInfo})
 const before={window:globalThis.window,confirm:globalThis.confirm}
 globalThis.window={dispatchEvent:()=>true};globalThis.confirm=()=>true
 function draw(){let pass=0;do{changed=false;hook=0;tree=Shop({close(){}});while(effects.length)effects.shift()();assert.ok(++pass<10)}while(changed);return tree}
 function button(label){return nodes(draw(),n=>n.type==='button'&&textOf(n).includes(label))[0]}
 function close(){for(const slot of slots)slot?.cleanup?.();globalThis.window=before.window;globalThis.confirm=before.confirm}
 return{draw,button,calls,close}
}

test('unknown snack request is disabled and guarded, while existing request cancellation remains available',async()=>{
 const app=shopSetup();try{
  app.draw();await settle();app.draw()
  app.button(unknown.name).props.onClick()
  const blocked=nodes(app.draw(),n=>n.type==='button'&&textOf(n)==='상품 안내 준비 중')[0];assert.equal(blocked.props.disabled,true)
  blocked.props.onClick();await settle()
  assert.equal(app.calls.filter(x=>x.name==='gd_redeem_points').length,0)
  nodes(app.draw(),n=>n.type==='button'&&n.props['aria-label']==='상품 상세 닫기')[0].props.onClick()
  app.button('교환 내역').props.onClick();app.button('신청 취소').props.onClick();await settle()
  assert.deepEqual(app.calls.find(x=>x.name==='gd_cancel_point_redemption'),{name:'gd_cancel_point_redemption',args:{p_id:'old-request'}})
 }finally{app.close()}
})
