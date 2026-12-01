import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const m={exports:{}}
new Function('module','exports',ts.transpileModule(readFileSync(new URL('../src/checkoutFeedback.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(m,m.exports)
const {paymentWaitSeconds,paymentWaitLabel,checkoutRefundNotice,platformRefundChanged,platformRefundRecord}=m.exports
const state={phase:'payment',checkout_mode:'platform'}
const refunded={platform_refunded_at:'2026-11-29T10:00:00Z',platform_paid_at:null,platform_refund_amount:5700,refunded_amount:11400}

test('payment waiting shows elapsed time since my actual payment, without negative or invalid clocks',()=>{
  assert.equal(paymentWaitSeconds('2026-11-29T10:00:00Z',Date.parse('2026-11-29T10:01:30Z')),90)
  assert.equal(paymentWaitLabel(90),'1분 30초')
  assert.equal(paymentWaitSeconds('bad',Date.now()),0)
  assert.equal(paymentWaitSeconds('2026-11-29T10:00:00Z',Date.parse('2026-11-29T09:59:59Z')),0)
})
test('a changed bill compares the latest payment refund, not the cumulative refunded amount',()=>{
  assert.deepEqual(checkoutRefundNotice(state,refunded),{cancelled:false,previous:5700,recalculated:true})
  assert.deepEqual(checkoutRefundNotice({...state,phase:'menu'},refunded),{cancelled:false,previous:5700,recalculated:false})
  assert.equal(checkoutRefundNotice(state,{...refunded,platform_paid_at:'2026-11-29T10:01:00Z'}),null)
})
test('historical refunds with no per-refund amount stay readable without inventing a value',()=>{
  assert.equal(checkoutRefundNotice(state,{...refunded,platform_refund_amount:0}).previous,null)
  assert.equal(checkoutRefundNotice({...state,checkout_mode:'leader_transfer'},refunded),null)
  assert.equal(checkoutRefundNotice(state,{...refunded,platform_refunded_at:'bad'}),null)
  assert.equal(checkoutRefundNotice({...state,phase:'cancelled'},refunded).cancelled,true)
})

test('a person who left the room sees a refund instead of an instruction to pay again',()=>{
  assert.deepEqual(checkoutRefundNotice(state,refunded,false),{cancelled:true,previous:5700,recalculated:false})
})
test('refund notifications require a new timestamp and a balance change and do not replay on an older cached snapshot',()=>{
  assert.equal(platformRefundChanged({refunded_amount:5700,platform_refunded_at:'old'},refunded),true)
  assert.equal(platformRefundChanged(refunded,refunded),false)
  assert.equal(platformRefundChanged({platform_refunded_at:'old'},refunded),false)
  assert.equal(platformRefundChanged(undefined,refunded),false)
})

test('repayment moves only the older refund into history and preserves an unknown refund amount',()=>{
  assert.deepEqual(platformRefundRecord(refunded),{at:refunded.platform_refunded_at,historical:false,amount:5700})
  const repaid={...refunded,platform_paid_at:'2026-11-29T10:02:00Z'}
  assert.equal(platformRefundRecord(repaid).historical,true)
  assert.equal(platformRefundRecord({...repaid,platform_refund_amount:0}).amount,null)
  assert.equal(platformRefundRecord({...repaid,platform_refunded_at:'2026-11-29T10:03:00Z'}).historical,false)
  assert.equal(platformRefundRecord({...repaid,platform_refunded_at:'invalid'}),null)
})
