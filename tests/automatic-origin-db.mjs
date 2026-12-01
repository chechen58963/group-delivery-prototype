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
await db.exec(file('migrations/20261201071535_meeting_agreement_step.sql'))
const migration=file('migrations/20261201073709_automatic_origin_sharing.sql')
await db.exec(migration);await db.exec(migration)
const origin=(action,id,data={})=>sql('select gd_origin_action($1,$2,$3::jsonb)',[action,id,JSON.stringify(data)])
const mine=async(id,uid)=>(await people(id)).find(p=>p.user_id===uid)
await auth(a)
const id=(await sql("select gd_action('create',null,$1::jsonb) id",[JSON.stringify({restaurant:'맘스터치 충남대점',category:'버거',max_members:3,deadline:new Date(Date.now()+3600000).toISOString(),delivery_fee:3000,min_order:12000,meeting:'참가 후 함께 정하기'})]))[0].id
await sql("select gd_virtual_control($1,'disable')",[id])
await origin('record',id,{lat:36.3665,lng:127.3451})
assert.equal((await mine(id,a)).location_auto_share,true)
const before=(await state(id)).meeting_revision
await origin('record',id,{lat:37,lng:127})
assert.equal((await mine(id,a)).latitude,36.3665,'automatic recording is one-shot')
assert.equal((await state(id)).meeting_revision,before)
await auth(b);await act('apply',id)
assert.equal((await people(id)).length,0,'pending applicants cannot read other origins')
await assert.rejects(()=>origin('record',id,{lat:36,lng:127}),/수락된 참가자/)
await auth(a);await act('accept',id,{user_id:b})
await auth(b);await origin('record',id,{lat:36.3667,lng:127.3451})
await origin('disable',id)
assert.equal((await mine(id,b)).latitude,null)
assert.equal((await mine(id,b)).location_auto_share,false)
await origin('record',id,{lat:36.3667,lng:127.3451})
assert.equal((await mine(id,b)).latitude,null,'late GPS results cannot undo opt-out')
await origin('enable',id);await origin('record',id,{lat:36.3667,lng:127.3451})
assert.ok((await mine(id,b)).latitude)
await origin('replace',id,{lat:36.3668,lng:127.3451});assert.equal((await mine(id,b)).latitude,36.3668)
await assert.rejects(()=>origin('replace',id,{lat:200,lng:127}),/정상적인/)
await auth(outsider);assert.equal((await people(id)).length,0,'outsiders cannot read participant origins');await assert.rejects(()=>origin('record',id,{lat:36,lng:127}),/수락된 참가자/)
await admin();await db.exec('set role anon');await assert.rejects(()=>origin('record',id,{lat:36,lng:127}),/permission denied/)
await admin();await sql("update gd_order_states set phase='cancelled' where post_id=$1",[id])
await auth(a);await assert.rejects(()=>origin('record',id,{lat:36,lng:127}),/장소를 정하는 단계/)
await origin('disable',id);assert.equal((await mine(id,a)).latitude,null)
await admin();assert.equal((await people(id)).reduce((n,p)=>n+p.confirmed_amount,0),0)
console.log('PASS accepted-only sharing, one-time origin, persistent opt-out, stale GPS, re-enable, manual replace, anonymous and outsider denial, no payment mutations')
await db.close()
