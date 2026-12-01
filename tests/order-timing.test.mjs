import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const m={exports:{}}
new Function('module','exports',ts.transpileModule(readFileSync(new URL('../src/orderTiming.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(m,m.exports)
const {readyAt,timingSummary,canReportLate,pickupGraceDeadline,etaExpired,recruitmentPlan}=m.exports
test('open rooms use the renewed plan and omit contradictory legacy times', () => {
 const room = {status:'open',deadline:'2026-11-24T11:53:00Z',note:JSON.stringify({starts_at:'2026-11-24T12:03:00Z'})}
 assert.equal(recruitmentPlan(room,'2026-11-24T11:43:00Z'),'2026-11-24T12:03:00Z')
 room.note = JSON.stringify({starts_at:'2026-11-24T11:43:00Z'})
 assert.equal(recruitmentPlan(room),null)
 assert.equal(recruitmentPlan({...room,note:'기존 모집'}),null)
 assert.equal(recruitmentPlan({...room,status:'closed'},'2026-11-24T12:05:00Z'),'2026-11-24T12:05:00Z')
})
test('planned orders and delivery estimates are never pickup readiness',()=>{
 const s={phase:'delivering',planned_order_at:'2026-11-18T09:00:00Z',delivery_eta_start:'2026-11-18T10:00:00Z',delivery_eta_end:'2026-11-18T10:15:00Z'}
 assert.equal(readyAt(s),null);assert.match(timingSummary(s,Date.parse('2026-11-18T10:00:00Z')),/도착 예상/)
 assert.equal(canReportLate(s,'2026-11-18T09:00:00Z',Date.parse('2026-11-18T11:00:00Z')),false)
})

test('expired delivery estimates ask for confirmation without implying food has arrived',()=>{
 const s={phase:'delivering',delivery_eta_start:'2026-11-18T10:00:00Z',delivery_eta_end:'2026-11-18T10:15:00Z'}
 assert.equal(etaExpired(s,Date.parse('2026-11-18T10:15:01Z')),true)
 assert.match(timingSummary(s,Date.parse('2026-11-18T10:15:01Z')),/예상 시간이 지났어요/)
 assert.equal(readyAt(s),null)
 assert.equal(etaExpired({...s,phase:'arrived'},Date.parse('2026-11-18T11:00:00Z')),false)
})
test('pickup grace deadline is absent until ready and acknowledged and rejects malformed dates',()=>{
 const s={phase:'arrived',arrived_at:'2026-11-18T10:00:00Z'}
 assert.equal(pickupGraceDeadline(s,null),null)
 assert.equal(pickupGraceDeadline(s,'invalid'),null)
 assert.equal(pickupGraceDeadline(s,'2026-11-18T10:05:00Z'),Date.parse('2026-11-18T10:15:00Z'))
})
test('contactless pickup starts only when the food is actually placed',()=>{
 const s={phase:'arrived',pickup_mode:'contactless',arrived_at:'2026-11-18T09:00:00Z'}
 assert.equal(readyAt(s),null)
 s.pickup_dropped_at='2026-11-18T09:05:00Z';assert.equal(readyAt(s),s.pickup_dropped_at)
})
test('late grace starts after both readiness and the participant acknowledgement',()=>{
 const s={phase:'arrived',pickup_mode:'meet',arrived_at:'2026-11-18T09:00:00Z'}
 assert.equal(canReportLate(s,null,Date.parse('2026-11-18T10:00:00Z')),false)
 assert.equal(canReportLate(s,'2026-11-18T09:20:00Z',Date.parse('2026-11-18T09:29:59Z')),false)
 assert.equal(canReportLate(s,'2026-11-18T09:20:00Z',Date.parse('2026-11-18T09:30:00Z')),true)
})


test('managed platform courier arrival never counts as pickup readiness',()=>{
 const s={phase:'arrived',checkout_mode:'platform',platform_delivery_managed:true,platform_arrived_at:'2026-12-01T09:00:00Z',arrived_at:'2026-12-01T09:00:00Z',pickup_mode:'meet'}
 assert.equal(readyAt(s),null)
 assert.equal(pickupGraceDeadline(s,'2026-12-01T09:00:30Z'),null)
 assert.equal(canReportLate(s,'2026-12-01T09:00:30Z',Date.parse('2026-12-01T12:00:00Z')),false)
 assert.match(timingSummary(s),/배달 도착 · 리더가 수령 준비 중/)
 s.pickup_ready_at='2026-12-01T09:05:00Z'
 assert.equal(readyAt(s),s.pickup_ready_at)
 assert.equal(pickupGraceDeadline(s,'2026-12-01T09:00:30Z'),Date.parse('2026-12-01T09:15:00Z'))
 assert.equal(pickupGraceDeadline(s,'2026-12-01T09:07:00Z'),Date.parse('2026-12-01T09:17:00Z'))
})
test('managed contactless readiness requires actual placement rather than a generic ready timestamp',()=>{
 const s={phase:'arrived',checkout_mode:'platform',platform_delivery_managed:true,pickup_mode:'contactless',arrived_at:'2026-12-01T09:00:00Z',pickup_ready_at:'2026-12-01T09:05:00Z'}
 assert.equal(readyAt(s),null)
 s.pickup_dropped_at='2026-12-01T09:06:00Z'
 assert.equal(readyAt(s),s.pickup_dropped_at)
})
test('platform estimate expiry is checked by Baef while legacy pickup readiness is retained',()=>{
 const s={phase:'delivering',checkout_mode:'platform',platform_delivery_managed:true,delivery_eta_end:'2026-12-01T09:00:00Z'}
 assert.match(timingSummary(s,Date.parse('2026-12-01T09:00:01Z')),/배프가 확인 중/)
 const legacy={phase:'arrived',checkout_mode:'platform',platform_delivery_managed:false,arrived_at:'2026-12-01T09:00:00Z'}
 assert.equal(readyAt(legacy),legacy.arrived_at)
 assert.equal(readyAt({...legacy,checkout_mode:'leader_transfer'}),legacy.arrived_at)
})
