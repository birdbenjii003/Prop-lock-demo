'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {checkSample,audit}=require('../scripts/ncaab-research-integrity.cjs');
test('independent arithmetic checker rejects an incorrect count and mean',()=>{
 const rows=[1,2,3,4,5].map(points=>({points,minutes:20})),read=r=>r.points;
 const s={games:5,average:3,median:3,minutes:20,perMinute:.15,standardDeviation:Math.sqrt(2),lineComparison:{above:2,below:2,push:1,aboveFrequency:.4,belowFrequency:.4,pushFrequency:.2,meanMargin:0}};
 checkSample(s,rows,read,3);assert.throws(()=>checkSample({...s,average:4},rows,read,3));assert.throws(()=>checkSample({...s,lineComparison:{...s.lineComparison,above:3}},rows,read,3));
});
test('full three-method audit verifies 11 stats on chronological fixtures',()=>{
 const rows=[];for(let i=0;i<7;i++)for(let p=1;p<=12;p++){const team=p<=6?'1':'2',points=2*(p%3+2)+2;rows.push({sport:'NCAAB',provider:'ESPN',playerId:String(p),playerKey:'ncaab:espn:'+p,name:'Fixture '+p,gameId:String(1000+i),date:'2025-11-'+String(i+1).padStart(2,'0'),team,opponent:team==='1'?'2':'1',venueSide:team==='1'?'home':'away',completed:true,minutes:20+i,points,rebounds:p%5,assists:i%4,threes:2,steals:1,blocks:1,turnovers:2,shooting:{fgMade:p%3+2,fgAttempts:8,threeMade:2,threeAttempts:4,ftMade:0,ftAttempts:2},gamePeriods:2,finalMargin:team==='1'?5:-5});}
 const q=audit(rows,new Map());assert.equal(q.reports,132);assert.equal(q.cutoffReplays,33);assert.equal(q.sourceReady,0);
});
