import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import ts from 'typescript'
const require=createRequire(import.meta.url),cache=new Map()
function load(file){if(cache.has(file))return cache.get(file);const m={exports:{}};new Function('require','module','exports',ts.transpileModule(readFileSync('src/'+file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX}}).outputText)(id=>id.startsWith('.')?load(id.slice(2)+'.ts'):require(id),m,m.exports);cache.set(file,m.exports);return m.exports}
const {nearestOrderBranch,orderBranches,meetingBranchPoint}=load('orderBranch.ts')
const Notice=load('OrderBranchNotice.tsx').default
const front={lat:36.3617,lng:127.3454},back={lat:36.3705,lng:127.3481}
test('selects the nearest branch for every supported brand using the pickup point',()=>{
 for(const brand of ['더벤티','메가MGC커피','컴포즈커피','이디야커피','써브웨이','맘스터치','빽다방','롯데리아']){
 const list=orderBranches(brand);assert.equal(list.length,3)
 assert.equal(nearestOrderBranch(brand,front).name,list[0].name)
 assert.equal(nearestOrderBranch(brand,back).name,list[2].name)
 }
 assert.equal(nearestOrderBranch('더벤티 충남대정문점',front).name,'더벤티 충남대정문점')
})
test('selection changes with pickup point and never selects another brand',()=>{
 assert.notEqual(nearestOrderBranch('더벤티',front).name,nearestOrderBranch('더벤티',back).name)
 assert.ok(nearestOrderBranch('써브웨이',back).name.startsWith('써브웨이 '))
})
test('unknown custom places and locations outside the prepared area do not invent a distance',()=>{
 assert.equal(meetingBranchPoint({meeting:'채팅에서 합의한 곳'}),null)
 assert.ok(meetingBranchPoint({meeting:'충남대 정문'}))
 assert.deepEqual(meetingBranchPoint({meeting:'다른 곳',meeting_lat:back.lat,meeting_lng:back.lng}),back)
 assert.equal(nearestOrderBranch('더벤티',null),null)
 assert.equal(nearestOrderBranch('더벤티',{lat:NaN,lng:0}),null)
 assert.equal(nearestOrderBranch('더벤티',{lat:37.56,lng:126.97}),null)
 assert.equal(nearestOrderBranch('없는 가게',front),null)
})
test('branch notice displays branch, straight-line basis and deferred allocation without adding a second action',()=>{
 const html=renderToStaticMarkup(React.createElement(Notice,{restaurant:'더벤티',point:front,preview:true}))
 assert.match(html,/더벤티 충남대정문점/);assert.match(html,/직선 약 0m/);assert.match(html,/직선거리가 가장 가까운 지점/)
 assert.doesNotMatch(html,/<button/)
 const unknown=renderToStaticMarkup(React.createElement(Notice,{restaurant:'더벤티',point:null}))
 assert.match(unknown,/지도 위치가 정해지면/);assert.doesNotMatch(unknown,/직선 약/)
})
