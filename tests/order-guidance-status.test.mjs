import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const module={exports:{}}
new Function('module','exports',ts.transpileModule(readFileSync(new URL('../src/orderGuidance.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(module,module.exports)
const {orderNextStep}=module.exports

test('paid leaders and participants are directed to payment status instead of another payment',()=>{
  for(const role of ['leader','participant']){
    const context={role,application:'accepted',phase:'payment',platform:true,count:2}
    assert.equal(orderNextStep(context).action,'내 금액 결제하기')
    const paid=orderNextStep({...context,paymentComplete:true})
    assert.equal(paid.action,'결제 현황 보기')
    assert.match(paid.title,/결제를 마쳤/)
    assert.equal(paid.route,'payment')
    assert.equal(orderNextStep({...context,paymentComplete:false}).action,'내 금액 결제하기')
  }
})

test('completed virtual-only groups do not ask the user for an unavailable review',()=>{
  const context={role:'participant',application:'accepted',phase:'completed',platform:true,count:2}
  const virtual=orderNextStep({...context,reviewsAvailable:false})
  assert.doesNotMatch(virtual.title+virtual.description,/후기|평가/)
  assert.equal(virtual.route,'complete')
  assert.match(orderNextStep({...context,reviewsAvailable:true}).title,/후기/)
})
