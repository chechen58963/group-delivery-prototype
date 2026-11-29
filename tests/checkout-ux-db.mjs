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
const room = async () => {
  await auth(a)
  const id=(await sql("select gd_action('create',null,$1::jsonb) id",[JSON.stringify({restaurant:'맘스터치 충남대점',category:'버거',max_members:2,deadline:new Date(Date.now()+3600000).toISOString(),delivery_fee:3001,min_order:12000,meeting:'정문 벤치'})]))[0].id
  await sql("select gd_virtual_control($1,'disable')",[id])
  await auth(b);await act('apply',id);await auth(a);await act('accept',id,{user_id:b})
  for(const uid of [a,b]){await auth(uid);await sql('select gd_save_basket($1,$2::jsonb)',[id,JSON.stringify([{id:1,quantity:2}])])}
  await auth(a);await act('close',id)
  return id
}

await db.exec(file('APPLY-PLATFORM-CHECKOUT.sql'))
await db.exec(file('APPLY-RECRUITMENT-SCHEDULE.sql'))
const historical=await room();await checkout('finalize',historical)
const historicalBill=(await people(historical))[0]
await checkout('pay',historical,{amount:historicalBill.food_total+historicalBill.fee,method:'card'});await act('cancel',historical)
const historicalState=await state(historical),historicalPeople=await people(historical)
await admin()
const migration='migrations/20261129142940_checkout_waiting_and_refunds.sql'
await db.exec(file(migration));await db.exec(file(migration))
await auth(a)
assert.deepEqual(await state(historical),historicalState)
assert.deepEqual((await people(historical)).map(({platform_refund_amount,...p})=>p),historicalPeople)
assert.ok((await people(historical)).every(p=>p.platform_refund_amount===0))
console.log('PASS: pre-existing completed/refunded ledgers remain intact; historical cumulative refunds are not guessed as a last payment')
const remind = id => sql('select gd_platform_remind($1) at',[id])
const pay = async (id,uid) => {
  await auth(uid)
  const me=(await people(id)).find(p=>p.user_id===uid)
  await checkout('pay',id,{amount:me.food_total+me.fee-me.coupon_discount,method:'card'})
}
const oldPayment = async (id,uid) => {
  await admin();await sql("update gd_order_people set platform_paid_at=clock_timestamp()-interval '61 seconds' where post_id=$1 and user_id=$2",[id,uid]);await auth(uid)
}
const reminderCount = async id => (await sql("select count(*)::int n from gd_messages where post_id=$1 and body like '결제 확인 부탁드려요.%'",[id]))[0].n

const id=await room();await checkout('finalize',id)
await assert.rejects(remind(id),/내 결제를 마친/)
await auth(outsider);await assert.rejects(remind(id),/참여 중/)
await auth(a);await pay(id,a)
await assert.rejects(remind(id),/1분이 지나면/)
await oldPayment(id,a)
const first=(await remind(id))[0].at
assert.deepEqual((await remind(id))[0].at,first)
assert.equal(await reminderCount(id),1)
await assert.rejects(sql('insert into gd_checkout_reminders(post_id,user_id,paid_at) values($1,$2,now())',[id,a]),/permission denied/)
await assert.rejects(sql('delete from gd_checkout_reminders where post_id=$1',[id]),/permission denied/)
await admin();await sql('insert into gd_checkout_reminders(post_id,user_id,paid_at) values($1,$2,now())',[id,b]);await auth(a)
assert.equal((await sql('select count(*)::int n from gd_checkout_reminders where post_id=$1',[id]))[0].n,1)
await auth(b);assert.equal((await sql('select count(*)::int n from gd_checkout_reminders where post_id=$1',[id]))[0].n,1)
await auth(outsider);assert.equal((await sql('select count(*)::int n from gd_checkout_reminders where post_id=$1',[id]))[0].n,0)
await db.exec("set role anon; select set_config('request.jwt.claim.sub','',false)")
await assert.rejects(remind(id),/permission denied/)
console.log('PASS: payment reminder requires accepted paid membership, waits one minute, is idempotent, and is read-only/recipient-scoped')

await auth(b);await act('withdraw',id);await auth(a)
let me=(await people(id)).find(p=>p.user_id===a)
const firstRefund=me.refunded_amount
assert.equal(me.platform_refund_amount,firstRefund)
await act('reopen',id);await auth(b);await act('apply',id);await auth(a);await act('accept',id,{user_id:b})
await auth(b);await sql('select gd_save_basket($1,$2::jsonb)',[id,JSON.stringify([{id:1,quantity:2}])]);await auth(a);await act('close',id)
await checkout('finalize',id)
await pay(id,a);await oldPayment(id,a);await remind(id)
assert.equal(await reminderCount(id),2)
await auth(b);await act('withdraw',id);await auth(a)
me=(await people(id)).find(p=>p.user_id===a)
assert.equal(me.platform_refund_amount,me.refunded_amount-firstRefund)
assert.ok(me.refunded_amount>me.platform_refund_amount)
await act('cancel',id)
console.log('PASS: a new payment cycle can request once again; repeated roster changes retain only the last actual refund amount')

const dispatch=await room();await checkout('finalize',dispatch);await pay(dispatch,a);await pay(dispatch,b)
await auth(a);await assert.rejects(remind(dispatch),/결제 대기/)
await sql('select gd_virtual_tick()');assert.equal((await state(dispatch)).phase,'ordered')
await admin();await sql("update gd_order_states set platform_submitted_at=clock_timestamp()-interval '5 seconds' where post_id=$1",[dispatch]);await auth(a)
await sql('select gd_virtual_tick()')
assert.ok((await state(dispatch)).platform_accepted_at);assert.equal((await state(dispatch)).phase,'ordered')
await admin();await sql("update gd_order_states set platform_accepted_at=clock_timestamp()-interval '16 seconds' where post_id=$1",[dispatch]);await auth(a)
await sql('select gd_virtual_tick()');assert.equal((await state(dispatch)).phase,'delivering')
await admin();await sql("update gd_order_states set updated_at=clock_timestamp()-interval '1 day' where post_id=$1",[dispatch]);await auth(a)
await sql('select gd_virtual_tick()');assert.equal((await state(dispatch)).phase,'delivering');assert.equal((await state(dispatch)).arrived_at,null)
await order('arrive',dispatch);await order('receive',dispatch);await auth(b);await order('receive',dispatch)
assert.equal((await state(dispatch)).phase,'completed')
console.log('PASS: merchant acceptance precedes automatic dispatch; real-room arrival and receipts still require explicit confirmation')

// A virtual leader must still advance delivery/arrival so a real participant can finish.
await auth(a);await sql('select gd_virtual_tick()')
const vr=(await sql("select p.id from gd_posts p join gd_virtual_rooms v on v.post_id=p.id where v.virtual_leader and p.status='open' limit 1"))[0].id
await admin();await sql("update gd_order_states set checkout_mode='platform' where post_id=$1 and phase='menu'",[vr]);await auth(a)
await act('apply',vr);await sql('select gd_virtual_tick()')
await sql('select gd_save_basket($1,$2::jsonb)',[vr,JSON.stringify([{id:1,quantity:4}])]);await sql('select gd_virtual_tick()')
await pay(vr,a);await sql('select gd_virtual_tick()')
await admin();await sql("update gd_order_states set platform_submitted_at=clock_timestamp()-interval '30 seconds',updated_at=clock_timestamp()-interval '30 seconds' where post_id=$1",[vr]);await auth(a)
await sql('select gd_virtual_tick()');assert.ok((await state(vr)).platform_accepted_at)
await admin();await sql("update gd_order_states set updated_at=clock_timestamp()-interval '30 seconds' where post_id=$1",[vr]);await auth(a)
await sql('select gd_virtual_tick()');assert.equal((await state(vr)).phase,'delivering')
await admin();await sql("update gd_order_states set updated_at=clock_timestamp()-interval '30 seconds' where post_id=$1",[vr]);await auth(a)
await sql('select gd_virtual_tick()');assert.equal((await state(vr)).phase,'arrived')
await order('receive',vr);await sql('select gd_virtual_tick()');assert.equal((await state(vr)).phase,'completed')
console.log('PASS: virtual-led rooms retain automatic arrival and the real participant can complete their receipt')

// Calls through the old manual-transfer workflow must not produce platform refund labels.
const legacy=await room()
await admin();await sql("update gd_order_states set checkout_mode='leader_transfer' where post_id=$1",[legacy]);await auth(a)
await order('account',legacy,{bank:'테스트은행',account:'123456',holder:'테스터'});await order('finalize',legacy)
await auth(b);await order('claim-transfer',legacy);await auth(a);await order('confirm-transfer',legacy,{user_id:b})
await act('cancel',legacy)
assert.equal((await people(legacy)).find(p=>p.user_id===b).platform_refund_amount,0)
assert.equal((await state(legacy)).checkout_mode,'leader_transfer')
await admin()
const preservedStates=await sql('select * from gd_order_states order by post_id'),preservedPeople=await sql('select * from gd_order_people order by post_id,user_id')
await db.exec(file(migration))
assert.deepEqual(await sql('select * from gd_order_states order by post_id'),preservedStates)
assert.deepEqual(await sql('select * from gd_order_people order by post_id,user_id'),preservedPeople)
console.log('PASS: legacy transfer cancellation stays on its original accounting path; migration rerun leaves populated orders and refunds unchanged')
await db.close()
