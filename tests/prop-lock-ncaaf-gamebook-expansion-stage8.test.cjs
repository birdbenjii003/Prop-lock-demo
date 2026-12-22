'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {select,diagnose}=require('../scripts/prop-lock-ncaaf-gamebook-expansion-stage8.cjs');
const date='2025-11-28T20:00:00Z',status={type:{name:'STATUS_FINAL',completed:true}};
function event(id,home='59',away='61'){return {id,date,status,competitions:[{id,date,status,competitors:[{homeAway:'home',team:{id:home}},{homeAway:'away',team:{id:away}}]}]};}
test('fixed archive excludes rival date',()=>{assert.equal(diagnose({games:[],dir:'no-such-dir'}),'DATE_OUTSIDE_FIXED_2025_COLLECTION_WINDOW');assert.throws(()=>diagnose({games:[{date:'2025-11-28'}],dir:'no-such-dir'}));});
test('only exact two-team final rivalry selected',()=>{assert.equal(select({events:[event('123'),event('456','12','34')]}).id,'123');assert.throws(()=>select({events:[event('123','12','34')]}));assert.throws(()=>select({events:[event('123'),event('456')]}));});
test('malformed or incomplete sources withheld',()=>{assert.throws(()=>select({}));assert.throws(()=>select({events:[{...event('123'),status:{type:{name:'STATUS_IN_PROGRESS'}}}]}));});
