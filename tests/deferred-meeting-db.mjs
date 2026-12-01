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

const migration=file('migrations/20261201070238_deferred_meeting_recommendations.sql')
await db.exec(migration);await db.exec(migration)
await auth(a)
const id=(await sql("select gd_action('create',null,$1::jsonb) id",[JSON.stringify({restaurant:'맘스터치 충남대점',category:'버거',max_members:3,deadline:new Date(Date.now()+3600000).toISOString(),delivery_fee:3000,min_order:12000,meeting:'참가 후 함께 정하기'})]))[0].id
await sql("select gd_virtual_control($1,'disable')",[id])
assert.equal((await state(id)).meeting,'참가 후 함께 정하기')
assert.equal((await sql('select pickup_lat from gd_posts where id=$1',[id]))[0].pickup_lat,null)
await auth(b);await act('apply',id);await auth(a);await act('accept',id,{user_id:b})
await admin()
await assert.rejects(()=>sql("update gd_order_states set phase='payment' where post_id=$1",[id]),/수령 장소를 선택/)
assert.equal((await state(id)).phase,'menu')
const virtual=(await sql('select gd_new_virtual_actor(2) id'))[0].id
await sql("insert into gd_participations(post_id,user_id,status) values($1,$2,'accepted')",[id,virtual])
await sql('insert into gd_order_people(post_id,user_id) values($1,$2) on conflict do nothing',[id,virtual])
await auth(a);await order('share-location',id,{lat:36.365,lng:127.345})
let rows=await people(id)
assert.ok(rows.find(p=>p.user_id===virtual).latitude)
assert.equal(rows.find(p=>p.user_id===b).latitude,null,'real participant origin never filled automatically')
await auth(outsider)
await assert.rejects(()=>order('share-location',id,{lat:36.364,lng:127.345}),/참가|참여|접근|권한/)
await auth(b);await order('share-location',id,{lat:36.366,lng:127.345})
await auth(a);await order('meeting',id,{meeting:'중앙도서관 앞',lat:36.3665,lng:127.3451,time:null})
await admin();await sql("update gd_order_states set phase='payment' where post_id=$1",[id])
assert.equal((await state(id)).phase,'payment')
assert.equal((await people(id)).reduce((n,p)=>n+p.confirmed_amount,0),0)
console.log('PASS deferred room creation, meeting guard, explicit sharing, virtual-only origins, outsider rejection, selection and payment preservation')
await db.close()
