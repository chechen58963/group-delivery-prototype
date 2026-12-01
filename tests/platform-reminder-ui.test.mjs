import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import React from 'react'
import ts from 'typescript'

const require=createRequire(import.meta.url)
function compile(file,imports={}) {
  const module={exports:{}}
  const code=ts.transpileModule(readFileSync(new URL('../src/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText
  new Function('require','module','exports',code)(name=>name in imports?imports[name]:name.endsWith('.css')?{}:require(name),module,module.exports)
  return module.exports
}
const paidAt='2026-11-29T10:00:00Z'
const now=Date.parse('2026-11-29T10:01:30Z')
const settle=()=>new Promise(resolve=>setImmediate(resolve))
function deferred(){let resolve,reject;const promise=new Promise((ok,no)=>{resolve=ok;reject=no});return{promise,resolve,reject}}

// Run the production function and its actual event handlers with persistent hook
// slots and effect cleanup. Only contexts and the network boundary are replaced.
function setup() {
  let hook=0,tree,changed=true,lookup=async()=>({data:null,error:null}),rpc=async()=>({data:'2026-11-29T10:01:31Z',error:null})
  const slots=[],effects=[],lookups=[],calls=[],refreshes=[]
  const person={post_id:'one',user_id:'me',food_total:3200,fee:1500,coupon_discount:0,confirmed_amount:4700,refunded_amount:0,platform_paid_at:paidAt}
  const other={...person,user_id:'other',confirmed_amount:0,platform_paid_at:null}
  const lifecycle={uid:'me',selectedId:'one',post:{id:'one',owner_id:'me',restaurant:'이디야커피'},mine:person,orderPeople:[person,other],members:[{user_id:'me',active:true},{user_id:'other',active:true}],state:{phase:'payment',checkout_mode:'platform'},busy:false}
  const react={...React,
    useState(initial){const index=hook++;if(!(index in slots))slots[index]=typeof initial==='function'?initial():initial;return[slots[index],value=>{const next=typeof value==='function'?value(slots[index]):value;if(!Object.is(next,slots[index])){slots[index]=next;changed=true}}]},
    useRef(value){const index=hook++;return slots[index]??(slots[index]={current:value})},
    useEffect(effect,deps){const index=hook++,old=slots[index];if(!old||deps.some((value,i)=>!Object.is(value,old.deps[i])))effects.push(()=>{old?.cleanup?.();slots[index]={deps,cleanup:effect()}})},
  }
  const supabase={from(){const filters={};const q={select(){return q},eq(key,value){filters[key]=value;return q},maybeSingle(){lookups.push(filters);return lookup(filters)}};return q},rpc(name,args){calls.push({name,args});return rpc(name,args)}}
  const noop=()=>null
  const {default:Component}=compile('PlatformPayment.tsx',{
    react,'./supabase':{supabase},'./DeliveryLifecycle':{useDeliveryLifecycle:()=>lifecycle,orderDue:p=>p.food_total+p.fee-p.coupon_discount},
    './SharedDelivery':{useSharedDelivery:()=>({nickname:id=>id==='me'?'나':'다른 배프'})},
    './MenuDiscoveryContext':{useMenuDiscovery:()=>({baskets:[]}),money:n=>n.toLocaleString('ko-KR')+'원'},
    './OrderBranchNotice':{default:noop},'./StorePricingSummary':{default:noop},'./orderBranch':{meetingBranchPoint:()=>null},
    './storeNames':{displayStoreName:s=>s},'./platformCheckout':compile('platformCheckout.ts'),
    './CancelOrderControl':{default:noop},'./OrderGuide':{OrderGuide:noop},'./ui/Modal':{Modal:noop},'./ui/Icon':{default:noop},'./CheckoutChangeNotice':{default:noop},
    './useNow':{useNow:()=>now},'./checkoutFeedback':compile('checkoutFeedback.ts'),
  })
  const oldWindow=globalThis.window
  globalThis.window={dispatchEvent:event=>{refreshes.push(event.type);return true}}
  function render(){let count=0;do{changed=false;hook=0;tree=Component({pop(){},push(){}});while(effects.length)effects.shift()();assert.ok(++count<10,'render settles')}while(changed);return tree}
  function nodes(node,predicate){if(!node||typeof node!=='object')return[];return[...(predicate(node)?[node]:[]),...React.Children.toArray(node.props?.children).flatMap(child=>nodes(child,predicate))]}
  function content(node){return typeof node==='string'||typeof node==='number'?String(node):React.Children.toArray(node?.props?.children).map(content).join('')}
  function button(){return nodes(render(),node=>node.type==='button'&&/결제 확인 요청|요청 중/.test(content(node)))[0]}
  function close(){for(const slot of slots)slot?.cleanup?.();globalThis.window=oldWindow}
  return{lifecycle,person,other,calls,lookups,refreshes,render,button,content:()=>content(render()),close,setLookup:fn=>{lookup=fn},setRpc:fn=>{rpc=fn}}
}

test('payment reminder loads the current cycle, blocks double clicks and stays sent after success',async()=>{
  const app=setup();try{
    assert.equal(app.button().props.disabled,true)
    await settle();const button=app.button();assert.equal(button.props.disabled,false)
    assert.deepEqual(app.lookups,[{post_id:'one',user_id:'me',paid_at:paidAt}])
    const pending=deferred();app.setRpc(()=>pending.promise)
    button.props.onClick();button.props.onClick();assert.equal(app.calls.length,1)
    pending.resolve({data:'2026-11-29T10:01:31Z',error:null});await settle()
    assert.equal(app.button().props.disabled,true)
    assert.match(app.content(),/결제 확인 요청 보냄/)
    assert.deepEqual(app.refreshes,['shared-delivery-refresh'])
  }finally{app.close()}
})

test('a saved reminder is restored without another notification',async()=>{
  const app=setup();try{
    app.setLookup(async()=>({data:{reminded_at:'2026-11-29T10:01:01Z'},error:null}))
    app.render();await settle()
    assert.equal(app.button().props.disabled,true)
    assert.match(app.content(),/이번 결제의 확인 요청을 보냈어요/)
    assert.equal(app.calls.length,0)
  }finally{app.close()}
})

test('a rejected lookup shows the chat alternative and cannot send blindly',async()=>{
  const app=setup();try{
    app.setLookup(async()=>{throw new Error('offline')})
    app.render();await settle()
    assert.equal(app.button().props.disabled,true)
    assert.match(app.content(),/확인 요청 기능을 불러오지 못했어요/)
    assert.match(app.content(),/채팅으로 이야기하기/)
    assert.equal(app.calls.length,0)
  }finally{app.close()}
})

test('a thrown request and an empty success response both remain retryable',async()=>{
  const app=setup();try{
    app.render();await settle()
    app.setRpc(async()=>{throw new Error('offline')});app.button().props.onClick();await settle()
    assert.equal(app.button().props.disabled,false)
    assert.match(app.content(),/요청을 보내지 못했어요/)
    app.setRpc(async()=>({data:null,error:null}));app.button().props.onClick();await settle()
    assert.equal(app.button().props.disabled,false)
    assert.equal(app.refreshes.length,0)
    app.setRpc(async()=>({data:'2026-11-29T10:01:31Z',error:null}));app.button().props.onClick();await settle()
    assert.match(app.content(),/결제 확인 요청 보냄/)
  }finally{app.close()}
})

test('changing rooms during a request neither locks the new room nor attaches the old result',async()=>{
  const app=setup();try{
    app.render();await settle();const first=deferred(),second=deferred()
    app.setRpc(()=>app.calls.length===1?first.promise:second.promise)
    app.button().props.onClick()
    app.lifecycle.selectedId='two';app.lifecycle.post={...app.lifecycle.post,id:'two'}
    app.render();await settle()
    assert.equal(app.button().props.disabled,false)
    app.button().props.onClick()
    first.resolve({data:'2026-11-29T10:01:31Z',error:null});await settle()
    assert.match(app.content(),/요청 중…/)
    assert.equal(app.refreshes.length,0)
    second.resolve({data:'2026-11-29T10:01:32Z',error:null});await settle()
    assert.match(app.content(),/결제 확인 요청 보냄/)
    assert.equal(app.refreshes.length,1)
  }finally{app.close()}
})

test('the one minute guard and phase change prevent premature or obsolete reminders',async()=>{
  const app=setup();try{
    app.person.platform_paid_at='2026-11-29T10:01:10Z'
    app.render();await settle();assert.equal(app.button().props.disabled,true)
    assert.match(app.content(),/40초 후/)
    app.person.platform_paid_at=paidAt;app.render();await settle()
    const pending=deferred();app.setRpc(()=>pending.promise);app.button().props.onClick()
    app.lifecycle.state.phase='ordered';app.render()
    pending.resolve({data:'2026-11-29T10:01:31Z',error:null});await settle()
    assert.equal(app.button(),undefined)
    assert.equal(app.refreshes.length,0)
  }finally{app.close()}
})
