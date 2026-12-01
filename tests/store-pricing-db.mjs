import { PGlite } from '../.tmp-db-check/node_modules/@electric-sql/pglite/dist/index.js'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
process.on('uncaughtException', e => { console.error(e.message, e.where ?? '', e.internalQuery ?? '', e.stack?.split('\n').slice(1, 3).join('\n')); process.exit(1) })
const db=new PGlite()
await db.exec(`create role anon;create role authenticated;create schema auth;
create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}',email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema public,auth to authenticated;grant execute on function auth.uid() to authenticated;`)
const file=name=>readFileSync(new URL('../supabase/'+name,import.meta.url),'utf8')
for(const name of ['setup.sql','signup-profiles.sql','menu-discovery.sql','distance-matching.sql','restore-workflow.sql','APPLY-CONSISTENCY-FIXES.sql','APPLY-MENU-IMPROVEMENTS.sql','APPLY-TESTER-FEEDBACK.sql','APPLY-VIRTUAL-USERS-GPS.sql','APPLY-UX-FLOW.sql','APPLY-ORDER-TIMING.sql','APPLY-ORDER-SUGGESTIONS.sql','APPLY-LEADER-REWARDS.sql','APPLY-PLATFORM-CHECKOUT.sql','APPLY-RECRUITMENT-SCHEDULE.sql','migrations/20261129142940_checkout_waiting_and_refunds.sql','migrations/20261201070238_deferred_meeting_recommendations.sql','migrations/20261201071535_meeting_agreement_step.sql','migrations/20261201073709_automatic_origin_sharing.sql','migrations/20261201123630_platform_delivery_readiness.sql'])await db.exec(file(name))
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',outsider='33333333-3333-4333-8333-333333333333'
await db.query('insert into auth.users(id,email_confirmed_at) values($1,now()),($2,now()),($3,now())',[a,b,outsider])
const sql=async(q,args=[]) => (await db.query(q,args)).rows
const auth=id=>db.exec(`set role authenticated;select set_config('request.jwt.claim.sub','${id}',false)`)
const admin=()=>db.exec('reset role')
const act=(action,id,data={})=>sql('select gd_action($1,$2,$3::jsonb) id',[action,id,JSON.stringify(data)])
const checkout=(action,id,data={})=>sql('select gd_platform_checkout($1,$2,$3::jsonb)',[action,id,JSON.stringify(data)])
const state=async id=>(await sql('select * from gd_order_states where post_id=$1',[id]))[0]
const post=async id=>(await sql('select * from gd_posts where id=$1',[id]))[0]
const people=id=>sql('select * from gd_order_people where post_id=$1 order by user_id',[id])
const create=async(data={})=>{
 await auth(a)
 const id=(await act('create',null,{restaurant:'맘스터치 충남대점',category:'버거',max_members:2,deadline:new Date(Date.now()+3600000).toISOString(),delivery_fee:7000,min_order:500,meeting:'참가 후 함께 정하기',...data}))[0].id
 await sql("select gd_virtual_control($1,'disable')",[id]);return id
}
const cancel=async id=>{await auth(a);await act('cancel',id)}
const join=async id=>{await auth(b);await act('apply',id);await auth(a);await act('accept',id,{user_id:b})}
const menus=async id=>{for(const uid of [a,b]){await auth(uid);await sql('select gd_save_basket($1,$2::jsonb)',[id,JSON.stringify([{id:1,quantity:2}])])}await auth(a)}
const choose=async(id,name='충남대 정문',point={})=>{
 await auth(a);await sql("select gd_meeting_action('choose',$1,$2::jsonb)",[id,JSON.stringify({expected:(await state(id)).meeting_revision,meeting:name,...point})])
 await auth(b);await sql("select gd_meeting_action('accept',$1,$2::jsonb)",[id,JSON.stringify({expected:(await state(id)).meeting_revision})]);await auth(a)
}
// Existing state/price history is byte-for-byte preserved by applying the update.
const legacy=await create();await cancel(legacy);await admin()
const beforePost=await post(legacy),beforeState=await state(legacy)
const migration=file('migrations/20261201133801_store_pricing_terms.sql')
await db.exec(migration);await db.exec(migration)
const {pricing_source,...afterPost}=await post(legacy),{store_quote,...afterState}=await state(legacy)
assert.equal(pricing_source,'manual');assert.equal(store_quote,null);assert.deepEqual(afterPost,beforePost);assert.deepEqual(afterState,beforeState)
console.log('PASS: applying twice preserves legacy prices, states and historical mode')

// Caller fields are not pricing authority; validation itself sees server values.
const id=await create({min_order:'not a number',delivery_fee:999999999})
let p=await post(id),s=await state(id)
assert.equal(p.pricing_source,'store');assert.equal(p.min_order,12000);assert.equal(p.delivery_fee,3000)
assert.equal(s.store_quote.status,'estimated');assert.equal(s.store_quote.branch_name,null)
await join(id);await menus(id);await act('close',id)
await choose(id,'알 수 없는 공개 장소')
await assert.rejects(()=>checkout('finalize',id),/지도에서/)
assert.equal((await state(id)).phase,'menu');assert.ok((await people(id)).every(p=>p.food_total===0&&p.fee===0))
console.log('PASS: new-room values are authoritative; an unlocated meeting cannot start checkout')

await choose(id)
s=await state(id);p=await post(id)
assert.equal(s.store_quote.status,'quoted');assert.equal(s.store_quote.branch_name,'맘스터치 충남대점')
assert.ok(s.store_quote.distance_m>0&&s.store_quote.distance_m<1000);assert.equal(s.store_quote.delivery_fee,3000)
assert.equal(p.delivery_fee,s.store_quote.delivery_fee)
const firstQuote=s.store_quote
await sql('select gd_virtual_tick()');assert.deepEqual((await state(id)).store_quote,firstQuote,'background tick never refreshes a displayed quote')
await choose(id,'남쪽 공개 장소',{lat:36.345,lng:127.3444})
s=await state(id);p=await post(id)
assert.ok(s.store_quote.distance_m>1000);assert.equal(s.store_quote.distance_fee,500);assert.equal(p.delivery_fee,3500)
await choose(id,'충남대 후문')
s=await state(id);p=await post(id)
assert.equal(s.store_quote.branch_name,'맘스터치 충남대후문점');assert.equal(s.store_quote.distance_fee,0);assert.equal(p.delivery_fee,3000)
console.log('PASS: selected place chooses the nearest branch and updates both quote and post fee')

// Freeze the quote the people actually saw, even if catalogue settings change.
await choose(id,'남쪽 공개 장소',{lat:36.345,lng:127.3444});s=await state(id)
await admin();await sql("update gd_menu_catalog set goal_amount=13000,delivery_base_fee=5000 where store_name='맘스터치 충남대점'")
await auth(a);await checkout('finalize',id)
s=await state(id);p=await post(id)
assert.equal(s.store_quote.status,'locked');assert.ok(s.store_quote.locked_at);assert.equal(p.delivery_fee,3500);assert.equal(p.min_order,12000)
assert.equal((await people(id)).reduce((n,x)=>n+x.fee,0),p.delivery_fee)
const locked=s.store_quote
await admin();await sql('update gd_posts set delivery_fee=0,min_order=1,pricing_source=$2 where id=$1',[id,'manual'])
assert.equal((await post(id)).delivery_fee,3500);assert.equal((await post(id)).min_order,12000);assert.equal((await post(id)).pricing_source,'store')
await sql("update gd_order_states set store_quote='{}'::jsonb where post_id=$1",[id]);assert.deepEqual((await state(id)).store_quote,locked)
await auth(b);await assert.rejects(()=>sql('update gd_posts set delivery_fee=1 where id=$1',[id]),/permission denied/)
await assert.rejects(()=>sql("select gd_store_quote('맘스터치 충남대점')"),/permission denied/)
await auth(outsider);await assert.rejects(()=>checkout('pay',id,{amount:1,method:'card'}),/참여 중인/)
console.log('PASS: checkout locks displayed terms and ledger agrees; external clients cannot change prices')

// Partially paid withdrawals refund first and return to preparation with a new quote.
await auth(a);const mine=(await people(id)).find(x=>x.user_id===a)
await checkout('pay',id,{amount:mine.food_total+mine.fee,method:'card'})
await auth(b);await act('withdraw',id)
s=await state(id);p=await post(id)
assert.equal(s.phase,'menu');assert.equal(s.store_quote.status,'quoted');assert.equal(s.store_quote.locked_at,null)
assert.equal(p.delivery_fee,5500);assert.equal(p.min_order,13000)
assert.ok((await people(id)).every(x=>x.confirmed_amount===x.refunded_amount&&x.platform_paid_at===null))
await auth(a);await act('reopen',id);await join(id);await menus(id);await choose(id,'충남대 정문');await auth(a);await act('close',id);await checkout('finalize',id)
assert.equal((await state(id)).store_quote.status,'locked')
assert.equal((await people(id)).reduce((n,x)=>n+x.fee,0),5000)
await cancel(id)
console.log('PASS: roster changes refund paid users and require a fresh consistent quote before relocking')

// Matching uses the same catalogue terms as actual room creation.
for(const uid of [a,b]){await auth(uid);await sql("select gd_save_order_preference('이디야커피 충대정문점',1,1,'exact',true,now(),now()+interval '1 hour','cnu-main',36.3621,127.3444)")}
await auth(a);const offers=(await sql('select gd_order_suggestions() value'))[0].value
assert.ok(offers.length);assert.ok(offers.every(x=>x.delivery_fee===2500&&x.my_fee===1250&&x.my_total===x.my_item.price+1250))
await admin();await db.exec('set role anon')
await assert.rejects(()=>sql('select gd_order_suggestions()'),/permission denied/)
const rooms=await sql('select * from gd_public_rooms()');assert.ok(rooms.every(x=>['manual','store'].includes(x.pricing_source)))
assert.ok(rooms.every(x=>!('owner_id' in x)&&!('store_quote' in x)))
console.log('PASS: suggestions match store pricing and public summaries reveal no private quote or identity')

// Virtual seed and direct automatic phase updates follow the same rules.
await admin();await sql("update gd_posts set status='cancelled' where id in(select post_id from gd_virtual_rooms where virtual_leader)")
await auth(a);await sql('select gd_virtual_tick()');await admin()
const virtual=(await sql("select p.id from gd_posts p join gd_virtual_rooms v on v.post_id=p.id where v.virtual_leader and p.status='open' and p.pricing_source='store' limit 1"))[0]
assert.ok(virtual)
await auth(outsider);await act('apply',virtual.id);await sql('select gd_virtual_tick()')
await sql('select gd_save_basket($1,$2::jsonb)',[virtual.id,JSON.stringify([{id:1,quantity:5}])])
await sql('select gd_virtual_tick()');assert.equal((await state(virtual.id)).phase,'menu')
await sql("select gd_meeting_action('choose',$1,$2::jsonb)",[virtual.id,JSON.stringify({expected:(await state(virtual.id)).meeting_revision,meeting:'좌표 없는 장소'})])
await sql('select gd_virtual_tick()');assert.equal((await state(virtual.id)).phase,'menu','unquoted virtual leader cannot abort the global tick')
await sql("select gd_meeting_action('choose',$1,$2::jsonb)",[virtual.id,JSON.stringify({expected:(await state(virtual.id)).meeting_revision,meeting:'충남대 정문'})])
await sql('select gd_virtual_tick()')
assert.equal((await state(virtual.id)).phase,'payment');assert.equal((await state(virtual.id)).store_quote.status,'locked')
assert.equal((await people(virtual.id)).reduce((n,x)=>n+x.fee,0),(await post(virtual.id)).delivery_fee)
await admin();const snapshot={p:await post(virtual.id),s:await state(virtual.id),people:await people(virtual.id)}
await db.exec(migration);assert.deepEqual({p:await post(virtual.id),s:await state(virtual.id),people:await people(virtual.id)},snapshot)
console.log('PASS: virtual driver waits for a located quote, locks consistent fees, and migration reruns preserve paid state')
await db.close()
