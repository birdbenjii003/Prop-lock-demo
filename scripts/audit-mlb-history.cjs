'use strict';
const assert=require('node:assert/strict');
const {schedule,normalize}=require('./mlb-history-foundation.cjs');
let requests=0;
async function get(path){
 if(++requests>9)throw Error('Request budget exceeded');
 const res=await fetch('https://statsapi.mlb.com/api/v1/'+path,{redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!res.ok)throw Error('MLB HTTP '+res.status);
 const reader=res.body.getReader();let size=0;const parts=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>4000000)throw Error('Response limit exceeded');parts.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
 return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
async function main(){
 const games=schedule(await get('schedule?sportId=1&startDate=2026-09-01&endDate=2026-09-07&gameType=R'));
 assert.ok(games.length>=8,'Insufficient final regular-season games');
 const selected=games.filter(g=>g.home===147||g.away===147).slice(0,6);
 for(const g of games)if(selected.length<8&&!selected.some(x=>x.gameId===g.gameId))selected.push(g);
 const rows=[],withheld=[],counts=[];
 for(const g of selected){const x=normalize(await get('game/'+g.gameId+'/boxscore'),g);assert.ok(x.rows.some(r=>r.role==='BATTER')&&x.rows.some(r=>r.role==='PITCHER'));rows.push(...x.rows);withheld.push(...x.withheld);counts.push({gameId:g.gameId,date:g.date,home:g.home,away:g.away,rows:x.rows.length,withheld:x.withheld.length});}
 assert.equal(new Set(rows.map(r=>[r.playerKey,r.gameId,r.role].join(':'))).size,rows.length);
 const names=new Map();for(const r of rows){if(names.has(r.playerKey))assert.equal(names.get(r.playerKey),r.name);names.set(r.playerKey,r.name);}
 console.log('MLB_FOUNDATION_AUDIT',JSON.stringify({requests,scheduleFinals:games.length,games:counts,teams:new Set(rows.map(r=>r.team)).size,players:names.size,battingRows:rows.filter(r=>r.role==='BATTER').length,pitchingRows:rows.filter(r=>r.role==='PITCHER').length,withheld:withheld.reduce((a,r)=>(a[r.reason]=(a[r.reason]||0)+1,a),{}),coverageComplete:false}));
 const categories={},fields={},shapes={};
 for(const w of withheld){
  const key=[w.role,w.reason,w.opportunityState||'NOT_CLASSIFIED',w.emptyStats?'EMPTY':'NONEMPTY'].join(':');
  categories[key]=(categories[key]||0)+1;
  for(const i of w.issues||[]){const k=[w.role,i.field,i.kind].join(':');fields[k]=(fields[k]||0)+1;}
  if(w.sourceKeys){const k=w.role+':'+w.sourceKeys.join(',');shapes[k]=(shapes[k]||0)+1;}
 }
 console.log('MLB_WITHHELD_DIAGNOSTIC',JSON.stringify({total:withheld.length,categories,fields,shapes}));
 assert.equal(Object.values(categories).reduce((a,b)=>a+b,0),withheld.length);
 assert.ok(withheld.filter(w=>w.reason==='STAT_FIELDS_INVALID').every(w=>w.issues?.length));
 assert.ok(rows.filter(r=>r.role==='BATTER').length>=80&&rows.filter(r=>r.role==='PITCHER').length>=16);
}
main().catch(e=>{console.error(e);process.exitCode=1;});
