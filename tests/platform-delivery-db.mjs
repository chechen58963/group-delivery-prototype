import { PGlite } from '../.tmp-db-check/node_modules/@electric-sql/pglite/dist/index.js'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

process.on('uncaughtException', e => { console.error(e.message, e.where ?? '', e.internalQuery ?? '', e.stack?.split('\n').slice(1, 3).join('\n')); process.exit(1) })
const db = new PGlite()
await db.exec(`create role anon; create role authenticated; create schema auth;
create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}',email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
grant usage on schema public,auth to authenticated; grant execute on function auth.uid() to authenticated;`)
const file = name => readFileSync(new URL('../supabase/' + name, import.meta.url), 'utf8')
for (const name of ['setup.sql','signup-profiles.sql','menu-discovery.sql','distance-matching.sql','restore-workflow.sql','APPLY-CONSISTENCY-FIXES.sql','APPLY-MENU-IMPROVEMENTS.sql','APPLY-TESTER-FEEDBACK.sql','APPLY-VIRTUAL-USERS-GPS.sql','APPLY-UX-FLOW.sql','APPLY-ORDER-TIMING.sql','APPLY-ORDER-SUGGESTIONS.sql','APPLY-LEADER-REWARDS.sql']) await db.exec(file(name))
const a='11111111-1111-4111-8111-111111111111', b='22222222-2222-4222-8222-222222222222', outsider='33333333-3333-4333-8333-333333333333'
await db.query('insert into auth.users(id,email_confirmed_at) values($1,now()),($2,now()),($3,now())',[a,b,outsider])
const auth = id => db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${id}',false)`)
const admin = () => db.exec('reset role')
const sql = async (q, params=[]) => (await db.query(q, params)).rows
const act = (action, id, data={}) => sql('select gd_action($1,$2,$3::jsonb)',[action,id,JSON.stringify(data)])
const order = (action,id,data={}) => sql('select gd_order_action($1,$2,$3::jsonb)',[action,id,JSON.stringify(data)])
const checkout = (action,id,data={}) => sql('select gd_platform_checkout($1,$2,$3::jsonb)',[action,id,JSON.stringify(data)])
const state = async id => (await sql('select * from gd_order_states where post_id=$1',[id]))[0]
const people = id => sql('select * from gd_order_people where post_id=$1 order by user_id',[id])

for(const name of ['APPLY-PLATFORM-CHECKOUT.sql','APPLY-RECRUITMENT-SCHEDULE.sql','migrations/20261129142940_checkout_waiting_and_refunds.sql','migrations/20261201070238_deferred_meeting_recommendations.sql','migrations/20261201071535_meeting_agreement_step.sql','migrations/20261201073709_automatic_origin_sharing.sql'])await db.exec(file(name))
const migration='migrations/20261201123630_platform_delivery_readiness.sql'
const tick=()=>sql('select gd_virtual_tick()')
const ready=id=>sql("select gd_delivery_action('ready',$1,'{}'::jsonb)",[id])
const pickup=(action,id,data={})=>sql('select gd_pickup_action($1,$2,$3::jsonb)',[action,id,JSON.stringify(data)])
const own=async(id,uid)=>(await people(id)).find(p=>p.user_id===uid)
const pay=async(id,uid)=>{await auth(uid);const p=await own(id,uid);await checkout('pay',id,{amount:p.food_total+p.fee-p.coupon_discount,method:'card'})}
const room=async({virtual=false,contactless=false,legacy=false}={})=>{
 await auth(a)
 const id=(await sql("select gd_action('create',null,$1::jsonb) id",[JSON.stringify({restaurant:'맘스터치 충남대점',category:'버거',max_members:virtual?3:2,deadline:new Date(Date.now()+3600000).toISOString(),delivery_fee:3000,min_order:12000,meeting:'참가 후 함께 정하기'})]))[0].id
 await sql("select gd_virtual_control($1,'disable')",[id])
 await auth(b);await act('apply',id);await auth(a);await act('accept',id,{user_id:b})
 let bot=null
 if(virtual){
  await admin();bot=(await sql('select gd_new_virtual_actor(2) id'))[0].id
  await sql("insert into gd_participations(post_id,user_id,status) values($1,$2,'accepted')",[id,bot])
  await sql('insert into gd_order_people(post_id,user_id) values($1,$2) on conflict do nothing',[id,bot])
  await sql('insert into gd_baskets(post_id,user_id,items,total) values($1,$2,$3::jsonb,9800)',[id,bot,JSON.stringify([{id:1,name:'싸이버거',price:4900,quantity:2}])])
 }
 for(const uid of [a,b]){await auth(uid);await sql('select gd_save_basket($1,$2::jsonb)',[id,JSON.stringify([{id:1,quantity:2}])])}
 await auth(a);let s=await state(id)
 await sql("select gd_meeting_action('choose',$1,$2::jsonb)",[id,JSON.stringify({expected:s.meeting_revision,meeting:'충남대 중앙도서관 앞',lat:36.3665,lng:127.3451})])
 await auth(b);s=await state(id);await sql("select gd_meeting_action('accept',$1,$2::jsonb)",[id,JSON.stringify({expected:s.meeting_revision})])
 if(contactless){
  await auth(a);s=await state(id);await pickup('propose',id,{note:'봉투에 닉네임을 적어 도서관 앞 탁자에 놓아요.',expected_updated_at:s.updated_at})
  await auth(b);s=await state(id);await pickup('agree',id,{expected_updated_at:s.updated_at})
 }
 await auth(a);await act('close',id)
 if(legacy){await admin();await sql("update gd_order_states set checkout_mode='leader_transfer' where post_id=$1",[id]);await auth(a)}
 return{id,bot}
}
const finalized=async(options={})=>{const r=await room(options);await auth(a);await checkout('finalize',r.id);await pay(r.id,a);await pay(r.id,b);await auth(a);if(r.bot)await tick();assert.equal((await state(r.id)).phase,'ordered');return r}
const accept=async id=>{
 await admin();await sql("update gd_order_states set platform_submitted_at=clock_timestamp()-interval '5 seconds' where post_id=$1",[id]);await auth(a);await tick()
 const s=await state(id);assert.ok(s.platform_accepted_at);assert.ok(s.delivery_eta_start);assert.ok(s.delivery_eta_end)
 assert.equal(Date.parse(s.delivery_eta_start)-Date.parse(s.platform_accepted_at),60000)
 assert.equal(Date.parse(s.delivery_eta_end)-Date.parse(s.platform_accepted_at),120000)
 return s
}
const dispatch=async id=>{
 await admin();await sql("update gd_order_states set delivery_eta_start=clock_timestamp()+interval '40 seconds',delivery_eta_end=clock_timestamp()+interval '100 seconds' where post_id=$1",[id]);await auth(a);await tick();assert.equal((await state(id)).phase,'delivering')
}
const arrive=async id=>{
 await admin();await sql("update gd_order_states set delivery_eta_start=clock_timestamp()-interval '31 seconds',delivery_eta_end=clock_timestamp()+interval '29 seconds',updated_at=clock_timestamp() where post_id=$1",[id]);await auth(a);await tick();const s=await state(id);assert.equal(s.phase,'arrived');assert.ok(s.platform_arrived_at);assert.deepEqual(s.arrived_at,s.platform_arrived_at);return s
}
// A truly historical completed order is created through the old flow before adoption.
const historical=await finalized();await auth(a);await order('arrive',historical.id);await order('receive',historical.id);await auth(b);await order('receive',historical.id);assert.equal((await state(historical.id)).phase,'completed')
await admin();const oldState=await state(historical.id),oldPeople=await people(historical.id)
await db.exec(file(migration));await db.exec(file(migration));await auth(a)
const adopted=await state(historical.id)
const {platform_delivery_managed,platform_arrived_at,pickup_ready_at,...historicalRest}=adopted
assert.deepEqual(historicalRest,oldState);assert.equal(platform_delivery_managed,false);assert.deepEqual(await people(historical.id),oldPeople)
console.log('PASS: migration adoption preserves historical completed states, receipt timestamps and paid ledgers')

const real=await finalized({virtual:true})
assert.equal((await state(real.id)).platform_delivery_managed,true)
await assert.rejects(()=>ready(real.id),/배프의 배달 도착/)
for(const action of ['arrive','delivering','delivery-eta'])await assert.rejects(()=>order(action,real.id),/배프가 안내/)
await assert.rejects(()=>order('receive',real.id),/수령 준비 완료/)
await assert.rejects(()=>order('pickup-notice-seen',real.id),/수령 준비 완료/)
let s=await accept(real.id);const eta=[s.delivery_eta_start,s.delivery_eta_end],acceptedAt=s.platform_accepted_at
await tick();s=await state(real.id);assert.deepEqual([s.delivery_eta_start,s.delivery_eta_end],eta);assert.deepEqual(s.platform_accepted_at,acceptedAt)
await dispatch(real.id);s=await arrive(real.id)
assert.equal(s.pickup_ready_at,null,'real leader preparation remains manual')
assert.equal((await own(real.id,real.bot)).received_at,null,'virtual participant cannot auto-receive before leader readiness')
const arrivedAt=s.platform_arrived_at,arrivalEta=[s.delivery_eta_start,s.delivery_eta_end]
await tick();s=await state(real.id);assert.deepEqual(s.platform_arrived_at,arrivedAt);assert.deepEqual([s.delivery_eta_start,s.delivery_eta_end],arrivalEta)
assert.equal((await own(real.id,real.bot)).received_at,null)
await auth(b);await assert.rejects(()=>ready(real.id),/리더만/);await assert.rejects(()=>order('receive',real.id),/수령 준비 완료/);await assert.rejects(()=>order('pickup-notice-seen',real.id),/수령 준비 완료/)
await auth(outsider);await assert.rejects(()=>ready(real.id),/리더만/)
await admin();await db.exec('set role anon');await assert.rejects(()=>ready(real.id),/permission denied/)
await auth(a);await assert.rejects(()=>sql('update gd_order_states set pickup_ready_at=clock_timestamp() where post_id=$1',[real.id]),/permission denied/)
await ready(real.id);const firstReady=(await state(real.id)).pickup_ready_at;assert.ok(firstReady)
await ready(real.id);assert.deepEqual((await state(real.id)).pickup_ready_at,firstReady,'ready is idempotent')
await tick();assert.ok((await own(real.id,real.bot)).received_at,'virtual participant auto-receives only after readiness')
await auth(b);await order('pickup-notice-seen',real.id);assert.ok((await own(real.id,b)).pickup_notice_seen_at)
await auth(a);await assert.rejects(()=>order('late-report',real.id,{user_id:b}),/10분/)
await order('receive',real.id);await auth(b);await order('receive',real.id);assert.equal((await state(real.id)).phase,'completed')
console.log('PASS: fixed automatic ETA, dispatch and arrival; real-leader preparation; pre-ready receipt/notice protection; role checks; idempotency and late-report timing')

const drop=await finalized({contactless:true});await accept(drop.id);await dispatch(drop.id);await arrive(drop.id)
await auth(a);await assert.rejects(()=>ready(drop.id),/사진/)
await auth(b);await assert.rejects(()=>order('pickup-notice-seen',drop.id),/수령 준비 완료/);await assert.rejects(()=>order('receive',drop.id),/수령 준비 완료/)
await assert.rejects(()=>pickup('dropoff',drop.id,{photo:'data:image/jpeg;base64,/9j/AA=='}),/리더/)
await auth(a);await assert.rejects(()=>pickup('dropoff',drop.id,{photo:'not-a-photo'}),/사진/)
await pickup('dropoff',drop.id,{photo:'data:image/jpeg;base64,/9j/AA=='})
s=await state(drop.id);assert.ok(s.pickup_dropped_at);assert.deepEqual(s.pickup_ready_at,s.pickup_dropped_at)
await auth(b);await order('pickup-notice-seen',drop.id);await order('receive',drop.id);await auth(a);await order('receive',drop.id);assert.equal((await state(drop.id)).phase,'completed')
console.log('PASS: contactless readiness still requires leader photo dropoff before notice/receipt')

const legacy=await room({legacy:true});await auth(a);await order('account',legacy.id,{bank:'테스트은행',account:'123456',holder:'테스터'});await order('finalize',legacy.id)
await auth(b);await order('claim-transfer',legacy.id);await auth(a);await order('confirm-transfer',legacy.id,{user_id:b});await order('leader-ready',legacy.id);await order('order',legacy.id);await order('delivering',legacy.id);await order('arrive',legacy.id)
assert.equal((await state(legacy.id)).platform_delivery_managed,false)
await order('receive',legacy.id);await auth(b);await order('receive',legacy.id);assert.equal((await state(legacy.id)).phase,'completed')
console.log('PASS: legacy leader-transfer workflow retains manual dispatch, arrival and receipts')

// A virtual leader follows the platform ETA and prepares automatically only after arrival.
await auth(a);await tick()
const vr=(await sql("select p.id from gd_posts p join gd_virtual_rooms v on v.post_id=p.id where v.virtual_leader and p.status='open' and p.deadline>clock_timestamp() order by p.id limit 1"))[0].id
await act('apply',vr);await tick();await sql('select gd_save_basket($1,$2::jsonb)',[vr,JSON.stringify([{id:1,quantity:4}])])
s=await state(vr);await sql("select gd_meeting_action('choose',$1,$2::jsonb)",[vr,JSON.stringify({expected:s.meeting_revision,meeting:'채팅에서 합의한 공개 장소'})]);await tick();assert.equal((await state(vr)).phase,'payment')
await pay(vr,a);await tick();assert.equal((await state(vr)).phase,'ordered')
await accept(vr)
await admin();await sql("update gd_order_states set updated_at=clock_timestamp()-interval '1 day' where post_id=$1",[vr]);await auth(a);await tick();assert.equal((await state(vr)).phase,'ordered','legacy virtual dispatch cannot bypass platform ETA')
await dispatch(vr)
await admin();await sql("update gd_order_states set updated_at=clock_timestamp()-interval '1 day' where post_id=$1",[vr]);await auth(a);await tick();assert.equal((await state(vr)).phase,'delivering','legacy virtual arrival cannot bypass platform ETA')
await arrive(vr);assert.equal((await state(vr)).pickup_ready_at,null)
await assert.rejects(()=>order('receive',vr),/수령 준비 완료/)
await admin();await sql("update gd_order_states set platform_arrived_at=clock_timestamp()-interval '4 seconds' where post_id=$1",[vr]);await auth(a);await tick()
s=await state(vr);assert.ok(s.pickup_ready_at);assert.equal(s.phase,'arrived')
await order('pickup-notice-seen',vr);await order('receive',vr);await tick();assert.equal((await state(vr)).phase,'completed')
console.log('PASS: virtual leader cannot bypass platform ETA, then prepares automatically after arrival without impersonating real receipts')
await admin();const finishedStates=await sql("select * from gd_order_states where phase='completed' order by post_id"),finishedPeople=await sql("select x.* from gd_order_people x join gd_order_states s on s.post_id=x.post_id where s.phase='completed' order by x.post_id,x.user_id")
await db.exec(file(migration));assert.deepEqual(await sql("select * from gd_order_states where phase='completed' order by post_id"),finishedStates);assert.deepEqual(await sql("select x.* from gd_order_people x join gd_order_states s on s.post_id=x.post_id where s.phase='completed' order by x.post_id,x.user_id"),finishedPeople)
console.log('PASS: rerunning migration leaves finished receipt, payment and readiness history unchanged')
await db.close()
