import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import ts from 'typescript'

const require=createRequire(import.meta.url)
let walking,lifecycle,calls,stops,refreshes
function compile(file,imports){
  const m={exports:{}}
  const code=ts.transpileModule(readFileSync(new URL('../src/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText
  new Function('require','module','exports',code)(id=>id in imports?imports[id]:id.endsWith('.css')?{}:require(id),m,m.exports)
  return m.exports
}
const imports={
  react:{...React,useContext:()=>walking,useState:value=>[value,()=>{}],useRef:value=>({current:value})},
  './supabase':{supabase:{}},
  './SharedDelivery':{useSharedDelivery:()=>({session:{user:{id:'me'}},isVirtual:()=>false})},
  './DeliveryLifecycle':{useDeliveryLifecycle:()=>lifecycle},
  './orderTiming':compile('orderTiming.ts',{}),'./useGpsWalk':{},
  './storeNames':compile('storeNames.ts',{}),
  './walkRewards':compile('walkRewards.ts',{}),
  './uiFeedback':{relativeDateTime:value=>value},
}
const {WalkingReceiptAction,WalkingRewardReceipt}=compile('WalkingRewards.tsx',imports)
const oldWindow=globalThis.window
globalThis.window={dispatchEvent:()=>{refreshes++;return true}}
test.after(()=>{globalThis.window=oldWindow})
const settle=()=>new Promise(resolve=>setImmediate(resolve))
function reset(){
  calls=[];stops=0;refreshes=0
  walking={ready:false,error:'포인트 조회 실패',busy:false,rewards:[],gps:{record:null,recording:false,stop(){stops++;return 138},start(){}},wallet:null,policyReady:false}
  lifecycle={post:{id:'room'},uid:'me',selectedId:'room',members:[{user_id:'me'}],mine:{received_at:null},state:{phase:'arrived'},busy:false,consistencyReady:true,act:async(...args)=>{calls.push(args);return true}}
}
function findButton(node){
  if(!node||typeof node!=='object')return null
  if(node.type==='button')return node
  for(const child of React.Children.toArray(node.props?.children)){const found=findButton(child);if(found)return found}
  return null
}
function action(){return findButton(WalkingReceiptAction())}

test('the footer snapshots the latest GPS distance once when receipt is clicked twice',async()=>{
  reset();walking.gps.record={post:'room',meters:130}
  let finish
  lifecycle.act=(...args)=>{calls.push(args);return new Promise(resolve=>{finish=resolve})}
  const button=action();button.props.onClick();button.props.onClick()
  assert.equal(stops,1);assert.equal(calls.length,1)
  assert.deepEqual(calls[0],['receive',{walk_meters:138,walk_source:'gps'}])
  finish(true);await settle();assert.equal(refreshes,1)
})

test('a GPS permission error or rewards outage does not prevent receipt with zero recorded metres',async()=>{
  reset();walking.gps.status='error'
  const button=action();assert.equal(button.props.disabled,false)
  button.props.onClick();await settle()
  assert.deepEqual(calls,[['receive',{walk_meters:0,walk_source:'gps'}]])
  assert.equal(stops,0);assert.equal(refreshes,1)
})

test('another room\'s recording is neither stopped nor attached to this receipt',async()=>{
  reset();walking.gps.record={post:'different-room',meters:300}
  action().props.onClick();await settle()
  assert.equal(stops,0);assert.equal(calls[0][1].walk_meters,0)
})

test('the nearby requester still submits zero metres',async()=>{
  reset();walking.gps.record={post:'room',meters:200}
  lifecycle.state={phase:'arrived',nearby_agreed:true,nearby_requester:'me'}
  action().props.onClick();await settle()
  assert.equal(stops,0);assert.equal(calls[0][1].walk_meters,0)
})

test('contactless dropoff, missing receipt data and completed receipt all block duplicate or premature submission',async()=>{
  reset();lifecycle.state.pickup_mode='contactless';lifecycle.state.pickup_dropped_at=null
  let button=action();assert.equal(button.props.disabled,true);button.props.onClick()
  lifecycle.state.pickup_dropped_at='2026-11-29T09:00:00Z';lifecycle.mine.received_at='2026-11-29T09:01:00Z'
  button=action();assert.equal(button.props.disabled,true);button.props.onClick()
  lifecycle.mine=null;button=action();assert.equal(button.props.disabled,true);button.props.onClick()
  await settle();assert.equal(calls.length,0);assert.equal(stops,0)
})

test('a failed receipt can be retried and does not announce a reward refresh',async()=>{
  reset();lifecycle.act=async(...args)=>{calls.push(args);return false}
  const button=action();button.props.onClick();await settle();button.props.onClick();await settle()
  assert.equal(calls.length,2);assert.equal(refreshes,0)
})

test('the supporting point panel is collapsed and does not duplicate the fixed receipt button',()=>{
  reset()
  const html=renderToStaticMarkup(React.createElement(WalkingRewardReceipt))
  assert.match(html,/<details class="baef-info-details baef-walk-details">/)
  assert.match(html,/수령하러 출발 · GPS 기록/)
  assert.doesNotMatch(html,/내 음식 수령 완료/)
})

test('managed platform receipt waits for leader preparation without stopping GPS or sending receipt',async()=>{
 reset();Object.assign(lifecycle.state,{checkout_mode:'platform',platform_delivery_managed:true,platform_arrived_at:'2026-12-01T09:00:00Z',arrived_at:'2026-12-01T09:00:00Z',pickup_ready_at:null})
 const tree=WalkingReceiptAction(),button=React.Children.toArray(tree.props.children).find(c=>c.type==='button')
 assert.equal(button.props.disabled,true)
 button.props.onClick();await settle();assert.equal(stops,0);assert.deepEqual(calls,[])
 lifecycle.state.pickup_ready_at='2026-12-01T09:02:00Z'
 const ready=WalkingReceiptAction(),readyButton=React.Children.toArray(ready.props.children).find(c=>c.type==='button')
 assert.equal(readyButton.props.disabled,false)
})
