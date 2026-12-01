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


await db.exec(file('APPLY-PLATFORM-CHECKOUT.sql'))
await db.exec(file('migrations/20261201070238_deferred_meeting_recommendations.sql'))
const migration=file('migrations/20261201071535_meeting_agreement_step.sql')
await db.exec(migration);await db.exec(migration)
const meeting=(action,id,data={})=>sql('select gd_meeting_action($1,$2,$3::jsonb)',[action,id,JSON.stringify(data)])
const rev=async id=>(await state(id)).meeting_revision
await auth(a)
const id=(await sql("select gd_action('create',null,$1::jsonb) id",[JSON.stringify({restaurant:'맘스터치 충남대점',category:'버거',max_members:3,deadline:new Date(Date.now()+3600000).toISOString(),delivery_fee:3000,min_order:12000,meeting:'참가 후 함께 정하기'})]))[0].id
await sql("select gd_virtual_control($1,'disable')",[id])
await auth(b);await act('apply',id);await auth(a);await act('accept',id,{user_id:b})
for(const uid of [a,b]){await auth(uid);await sql('select gd_save_basket($1,$2::jsonb)',[id,JSON.stringify([{id:1,quantity:2}])])}
await auth(a);await act('close',id)
await assert.rejects(()=>checkout('finalize',id),/수령 장소|수락/)
await meeting('choose',id,{expected:await rev(id),meeting:'도서관 앞',lat:36.3665,lng:127.3451})
let s=await state(id);assert.equal(s.meeting_votes[a],'accepted');assert.equal(s.meeting_votes[b],undefined)
await auth(outsider);await assert.rejects(()=>meeting('accept',id,{expected:s.meeting_revision}),/참가자/)
await auth(a);await assert.rejects(()=>checkout('finalize',id),/수락/)
await auth(b);await meeting('reject',id,{expected:await rev(id)})
assert.equal((await state(id)).meeting_votes[b],'rejected')
await auth(a);await assert.rejects(()=>checkout('finalize',id),/수락/)
const stale=await rev(id)
await meeting('choose',id,{expected:stale,meeting:'도서관 앞',lat:36.3665,lng:127.3451})
assert.equal((await state(id)).meeting_votes[b],undefined,'same place reproposal clears rejection')
await auth(b);await assert.rejects(()=>meeting('accept',id,{expected:stale}),/바뀌었어요/)
await meeting('accept',id,{expected:await rev(id)})
await auth(a);await order('share-location',id,{lat:36.366,lng:127.345})
assert.deepEqual((await state(id)).meeting_votes,{},'origin edits invalidate acceptance')
await meeting('choose',id,{expected:await rev(id),meeting:'정문 앞',lat:36.3665,lng:127.3451})
await auth(b);await meeting('accept',id,{expected:await rev(id)})
await auth(a);await checkout('finalize',id)
assert.equal((await state(id)).phase,'payment')
await assert.rejects(async()=>meeting('reject',id,{expected:await rev(id)}),/결제 전/)
await admin()
assert.equal((await people(id)).reduce((n,p)=>n+p.confirmed_amount,0),0)
// Virtual seed locations no longer preselect a meeting or abort their driver.
await auth(a);await sql('select gd_virtual_tick()');await admin()
const unused=await sql("select p.id,p.meeting,p.pickup_lat,s.meeting state_meeting,s.phase from gd_posts p join gd_virtual_rooms v on v.post_id=p.id join gd_order_states s on s.post_id=p.id where v.virtual_leader and p.status='open'")
assert.ok(unused.length);assert.ok(unused.every(p=>p.meeting==='참가 후 함께 정하기'&&p.pickup_lat===null&&p.state_meeting==='참가 후 함께 정하기'))
await auth(outsider)
const virtualRoom=unused[0].id
await act('apply',virtualRoom);await sql('select gd_virtual_tick()')
await sql('select gd_save_basket($1,$2::jsonb)',[virtualRoom,JSON.stringify([{id:1,quantity:4}])])
await sql('select gd_virtual_tick()')
assert.equal((await state(virtualRoom)).phase,'menu','virtual leader waits for place acceptance')
await meeting('choose',virtualRoom,{expected:await rev(virtualRoom),meeting:'채팅에서 정한 공개 장소'})
const virtualState=await state(virtualRoom)
assert.ok(Object.values(virtualState.meeting_votes).every(v=>v==='accepted'))
await sql('select gd_virtual_tick()')
assert.equal((await state(virtualRoom)).phase,'payment','virtual leader advances only after accepted place')
console.log('PASS proposal, per-member accept/reject, outsider and stale rejection, reset on origin change, payment guard and virtual room defaults')
await db.close()
