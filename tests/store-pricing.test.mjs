import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {createRequire} from 'node:module'
import path from 'node:path'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import ts from 'typescript'
const require=createRequire(import.meta.url),cache=new Map()
function load(file){
 const target=path.resolve('src',file);if(cache.has(target))return cache.get(target)
 const m={exports:{}};cache.set(target,m.exports)
 new Function('require','module','exports',ts.transpileModule(readFileSync(target,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText)(name=>{
  if(name==='./MenuDiscoveryContext')return{money:n=>n.toLocaleString('ko-KR')+'원'}
  if(name.endsWith('.css'))return{}
  if(!name.startsWith('.'))return require(name)
  const base=path.resolve(path.dirname(target),name),next=[base+'.ts',base+'.tsx'].find(existsSync)
  return load(next)
 },m,m.exports);cache.set(target,m.exports);return m.exports
}
const {storeBaseFee,storeMinimum,estimatedStoreQuote,readStoreQuote,withStorePricing}=load('storePricing.ts')
const Summary=load('StorePricingSummary.tsx').default,Branch=load('OrderBranchNotice.tsx').default
const store={menu_key:'coffee',goal_amount:8000,delivery_base_fee:2500},front={lat:36.3617,lng:127.3454}
const quote=estimatedStoreQuote('더벤티',store,front)
const render=(C,props)=>renderToStaticMarkup(React.createElement(C,props))

test('catalog terms use stored amounts and fall back consistently by food category',()=>{
 assert.equal(storeBaseFee(store),2500);assert.equal(storeBaseFee({...store,delivery_base_fee:0}),0)
 assert.equal(storeBaseFee({...store,delivery_base_fee:-1}),2500)
 assert.equal(storeBaseFee({menu_key:'burger'}),3000);assert.equal(storeMinimum(store),8000)
 assert.equal(storeMinimum({goal_amount:NaN}),0)
})
test('a place is needed for a branch quote and distance additions start beyond one kilometre',()=>{
 const noPlace=estimatedStoreQuote('더벤티',store,null)
 assert.equal(noPlace.status,'estimated');assert.equal(noPlace.branch_name,null);assert.equal(noPlace.delivery_fee,2500)
 assert.equal(quote.status,'quoted');assert.equal(quote.delivery_fee,2500)
 const far=estimatedStoreQuote('더벤티',store,{lat:36.39,lng:127.35})
 assert.ok(far.distance_m>1000)
 assert.equal(far.delivery_fee,2500+Math.max(0,Math.ceil((far.distance_m-1000)/1000))*500)
 assert.equal(estimatedStoreQuote('더벤티',store,{lat:37.56,lng:126.97}).status,'estimated')
})
test('server quote refresh immediately replaces old listing prices without changing a legacy order',()=>{
 const p={min_order:9000,delivery_fee:9999,pricing_source:'store',id:'p'}
 assert.deepEqual(withStorePricing(p,{store_quote:quote}),{...p,min_order:8000,delivery_fee:2500})
 const legacy={...p,pricing_source:'manual'}
 assert.equal(withStorePricing(legacy,{store_quote:quote}),legacy)
 assert.equal(withStorePricing(p,{store_quote:{...quote,delivery_fee:1234}}),p)
})
test('invalid or incomplete final quotes cannot be used as a displayed final amount',()=>{
 for(const bad of [{...quote,branch_name:null},{...quote,distance_m:-1},{...quote,branch_lat:null},{...quote,min_order:-1},{...quote,delivery_fee:0}])assert.equal(readStoreQuote(bad),null)
 assert.ok(readStoreQuote({...quote,status:'locked',locked_at:'2026-12-01T09:00:00Z'}))
})
test('meeting preview shows the candidate quote while payment shows the saved frozen amount',()=>{
 const locked={...quote,status:'locked',locked_at:'2026-12-01T09:00:00Z'}
 const props={restaurant:'더벤티',post:{min_order:8000,delivery_fee:2500,pricing_source:'store'},state:{store_quote:locked},store:{...store,delivery_base_fee:5500},point:front}
 const final=render(Summary,props)
 assert.match(final,/금액 확정/);assert.match(final,/2,500원/);assert.doesNotMatch(final,/5,500원/)
 const preview=render(Summary,{...props,preview:true})
 assert.match(preview,/5,500원/);assert.match(preview,/이 장소 기준 예상/);assert.doesNotMatch(preview,/금액 확정/)
 assert.equal(render(Summary,{...props,post:{...props.post,pricing_source:'manual'}}),'')
})
test('the ordered branch stays the stored branch even if current candidate geometry changes',()=>{
 const html=render(Branch,{restaurant:'더벤티',point:{lat:36.3705,lng:127.3481},ordered:true,quote:{...quote,status:'locked'}})
 assert.match(html,/더벤티 충남대정문점/);assert.doesNotMatch(html,/충남대후문점/)
})
