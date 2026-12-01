import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const cache=new Map()
function load(file){if(cache.has(file))return cache.get(file);const m={exports:{}};new Function('require','module','exports',ts.transpileModule(readFileSync('src/'+file+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(id=>load(id.slice(2)),m,m.exports);cache.set(file,m.exports);return m.exports}
const {orderChangeNotice}=load('orderChangeNotice'),{needsAttention}=load('userFlow')
const before={post_id:'one',phase:'ordered',checkout_mode:'platform',platform_delivery_managed:true,pickup_mode:'meet',meeting:'정문'}
test('automatic ETA is attributed to Baef and readiness gets its own notice',()=>{
 const eta={...before,delivery_eta_start:'2026-12-01T10:00:00Z',delivery_eta_end:'2026-12-01T10:01:00Z'}
 assert.match(orderChangeNotice(before,eta,'me'),/배프가 도착 예상 시간을 안내/)
 const arrived={...eta,phase:'arrived',platform_arrived_at:'2026-12-01T10:00:30Z',arrived_at:'2026-12-01T10:00:30Z'}
 assert.equal(orderChangeNotice(eta,arrived,'me'),null)
 const prepared={...arrived,pickup_ready_at:'2026-12-01T10:00:40Z'}
 assert.match(orderChangeNotice(arrived,prepared,'me'),/수령 준비가 끝났어요/)
 assert.equal(orderChangeNotice(prepared,prepared,'me'),null)
 const contactless={...arrived,pickup_mode:'contactless',pickup_proposer:'me',pickup_agreed_by:['me']}
 assert.match(orderChangeNotice(contactless,{...contactless,pickup_ready_at:prepared.pickup_ready_at,pickup_dropped_at:prepared.pickup_ready_at},'me'),/음식을 놓았어요/)
})
test('only leaders get an actionable pickup banner before preparation; participants wait for readiness',()=>{
 const context={uid:'me',post:{owner_id:'leader',status:'closed'},members:[{user_id:'me',status:'accepted',active:true}],state:{...before,phase:'arrived'},people:[{user_id:'me',received_at:null}]}
 assert.equal(needsAttention('receipt','배달 도착',context),false)
 context.post.owner_id='me';assert.equal(needsAttention('receipt','배달 도착',context),true)
 context.post.owner_id='leader';context.state.pickup_ready_at='2026-12-01T10:01:00Z'
 assert.equal(needsAttention('receipt','수령 준비 완료',context),true)
 context.people[0].received_at='2026-12-01T10:02:00Z';assert.equal(needsAttention('receipt','수령 준비 완료',context),false)
})
