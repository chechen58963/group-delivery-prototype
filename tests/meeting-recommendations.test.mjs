import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import ts from 'typescript'
const modules=new Map()
function load(file){
 if(modules.has(file))return modules.get(file)
 const m={exports:{}}
 const code=ts.transpileModule(readFileSync('src/'+file+'.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText
 new Function('require','module','exports',code)(id=>load(id.replace('./','')),m,m.exports)
 modules.set(file,m.exports);return m.exports
}
const {meetingRecommendations,balancedCenter,hasMeeting,DEFERRED_MEETING}=load('meetingRecommendations')
const {metersBetween}=load('userFlow')
const origin={lat:36.365,lng:127.345}
const p=(north,east=0)=>({lat:origin.lat+north/111195,lng:origin.lng+east/(111195*Math.cos(origin.lat*Math.PI/180))})
test('new rooms stay unprepared until a real place is selected',()=>{
 assert.equal(hasMeeting(DEFERRED_MEETING),false);assert.equal(hasMeeting(''),false);assert.equal(hasMeeting('충남대 정문'),true)
})
test('waits for every accepted member and refuses invalid points',()=>{
 assert.equal(meetingRecommendations([p(0)],2).ready,false)
 assert.equal(meetingRecommendations([p(0),{lat:NaN,lng:127}],2).ready,false)
 assert.equal(meetingRecommendations([p(0)],1).ready,false)
})
test('two members can meet when 780m apart but cannot when over 800m',()=>{
 const points=[p(0),p(780)],result=meetingRecommendations(points,2,[])
 assert.ok(result.center);assert.ok(points.every(p=>metersBetween(p,result.center)<=400))
 assert.equal(meetingRecommendations([p(0),p(820)],2,[]).center,null)
})
test('balanced center handles an uneven three-person group where centroid fails',()=>{
 const points=[p(0),p(0),p(790)],center=balancedCenter(points)
 assert.ok(points.every(p=>metersBetween(p,center)<=400))
 assert.ok(meetingRecommendations(points,3,[]).center)
})
test('only public candidates within 400m for everyone are returned and shortest maximum is first',()=>{
 const points=[p(-200),p(200)],places=[{...p(100),id:'b',name:'B'},{...p(0),id:'a',name:'A'},{...p(300),id:'far',name:'Far'}]
 const result=meetingRecommendations(points,2,places)
 assert.deepEqual(result.candidates.map(p=>p.id),['a','b'])
 assert.equal(result.candidates[0].distances.length,2)
})
test('five participants and collinear or duplicate coordinates remain finite',()=>{
 for(const points of [[p(0),p(0)],[p(-300),p(-100),p(0),p(200),p(300)]]){
 const result=meetingRecommendations(points,points.length,[]);assert.ok(result.center)
 assert.ok(points.every(p=>metersBetween(p,result.center)<=400))
 }
})
