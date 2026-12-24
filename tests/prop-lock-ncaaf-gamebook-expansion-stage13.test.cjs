'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {select}=require('../scripts/prop-lock-ncaaf-gamebook-expansion-stage13.cjs');
const s=require('../scripts/prop-lock-ncaaf-gamebook-expansion-stage12.json').find(x=>x.date==='2024-08-31');
const status={type:{name:'STATUS_FINAL',completed:true}},date='2024-08-31T19:30:00Z';
function event(id='123',name='Miami Hurricanes',score='41'){return {id,date,status,competitions:[{id,date,status,competitors:[{homeAway:'home',team:{id:'57',displayName:'Florida Gators'},score:'17'},{homeAway:'away',team:{id:'2390',displayName:name},score}]}]};}
test('exact final matchup and both scores reveal source ID',()=>assert.equal(select({events:[event()]},s).teamId,'2390'));
test('Miami Ohio or wrong score never accepted',()=>{assert.throws(()=>select({events:[event('123','Miami RedHawks')]},s));assert.throws(()=>select({events:[event('123','Miami Hurricanes','40')]},s));assert.throws(()=>select({events:[event(),event('456')]},s));});
