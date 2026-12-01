import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

const root=path.resolve('src'),cache=new Map()
function load(name){
  const filename=path.resolve(root,name)
  if(cache.has(filename))return cache.get(filename)
  const m={exports:{}}
  const code=ts.transpileModule(readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText
  new Function('require','module','exports',code)(specifier=>{
    const target=path.resolve(path.dirname(filename),specifier)
    return load(existsSync(target)?target:target+'.ts')
  },m,m.exports)
  cache.set(filename,m.exports);return m.exports
}
const {storeRecruitments,pickupNameConfirmed,restorePickupConfirmation,initialOrderWish,selectWishStore}=load('discoverySelection.ts')
const point={lat:36.3621,lng:127.3444},now=Date.parse('2026-11-29T04:00:00Z')
const raw=(id,extra={})=>({id,restaurant:'더벤티 충남대점',status:'open',deadline:'2026-11-29T05:00:00Z',member_count:1,max_members:2,delivery_fee:3000,meeting:'충남대 정문',pickup_lat:point.lat,pickup_lng:point.lng,...extra})
const shown=r=>({sharedId:r.id,restaurant:r.restaurant,status:'recruiting',currentMembers:r.member_count,maxMembers:r.max_members,leaderName:'리더'})

test('store choices keep undecided meetings discoverable without claiming a distance, and exclude stale or full rooms',()=>{
  const rows=[raw('near'),raw('far',{pickup_lat:point.lat+.01}),raw('past',{deadline:'2026-11-29T03:00:00Z'}),raw('full',{member_count:2}),raw('closed',{status:'closed'}),raw('unknown',{pickup_lat:null,pickup_lng:null})]
  assert.deepEqual(storeRecruitments(rows.map(shown),rows,'더벤티 충남대점',point,'near','near',now).map(v=>v.raw.id),['near','unknown'])
  assert.deepEqual(storeRecruitments(rows.map(shown),rows,'더벤티 충남대점',point,'all','near',now).map(v=>v.raw.id),['near','far','unknown'])
})

test('unavailable origins do not accidentally hide all-range store choices or fabricate a distance',()=>{
  const rows=[raw('near'),raw('unknown',{pickup_lat:null,pickup_lng:null})]
  const choices=storeRecruitments(rows.map(shown),rows,'더벤티 충남대점',null,'near','near',now)
  assert.equal(choices.length,2);assert.ok(choices.every(v=>v.distance===Infinity))
})

test('place confirmation binds both the visible name and exact map point',()=>{
  const draft={meeting:'도서관 앞',publicPoint:point,pickupConfirmation:{name:'도서관 앞',...point}}
  assert.equal(pickupNameConfirmed(draft),true)
  assert.equal(pickupNameConfirmed({...draft,meeting:'충남대 정문'}),false)
  assert.equal(pickupNameConfirmed({...draft,publicPoint:{...point,lat:point.lat+.001}}),false)
  // Naming a custom pin is accepted by a single explicit confirmation; no re-pick loop.
  const changed={...draft,meeting:'도서관 동쪽 벤치'}
  assert.equal(pickupNameConfirmed({...changed,pickupConfirmation:{name:changed.meeting,...changed.publicPoint}}),true)
})

test('old landmark drafts restore a known pair, but custom names must be confirmed',()=>{
  assert.equal(pickupNameConfirmed(restorePickupConfirmation({meeting:'충남대 정문',publicPoint:point})),true)
  assert.equal(pickupNameConfirmed(restorePickupConfirmation({meeting:'도서관 앞',publicPoint:point})),false)
})

const stores=[{store_name:'더벤티 충남대점',menus:[{id:1,name:'아메리카노',price:2000}]},{store_name:'이디야커피 충대정문점',menus:[{id:2,name:'라떼',price:4200},{id:3,name:'콜드브루',price:3900}]}]
test('wish setup restores only an actual saved choice and never picks a menu by its array position',()=>{
  assert.equal(initialOrderWish(stores,null).menu,0);assert.equal(initialOrderWish(stores,null).store,'')
  assert.equal(initialOrderWish(stores,{wish_store:stores[1].store_name,wish_menu_id:99}).menu,0)
  assert.equal(initialOrderWish(stores,{wish_store:stores[1].store_name,wish_menu_id:3}).menu,3)
  assert.equal(initialOrderWish([stores[0]],null,true).store,stores[0].store_name)
  assert.equal(initialOrderWish([stores[0]],null,true).menu,0)
  assert.equal(selectWishStore(initialOrderWish(stores,{wish_store:stores[1].store_name,wish_menu_id:3}),stores[0].store_name).menu,0)
})
