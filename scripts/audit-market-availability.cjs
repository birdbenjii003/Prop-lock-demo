'use strict';
// One independent public NBA injury source schema observation; no raw records or provider calls.
const {parseInjuries}=require('./prop-lock-market-availability.cjs');
(async()=>{
 const r=await fetch('https://site.api.espn.com/apis/site/v2/sports/basketball/nba/injuries',{redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!r.ok||!r.body)throw Error('INJURY_SOURCE_UNAVAILABLE');
 const reader=r.body.getReader();let size=0,chunks=[];try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>2*1024*1024){await reader.cancel();throw Error('INJURY_RESPONSE_LIMIT');}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
 const payload=JSON.parse(Buffer.concat(chunks).toString('utf8')),report=parseInjuries(payload),keys=x=>x&&typeof x==='object'?Object.keys(x).sort():[];
 const g=payload?.injuries?.[0],e=g?.injuries?.[0];let recognized=0,dated=0;for(const rows of report.byId?.values()??[])for(const row of rows){if(row.status)recognized++;if(row.sourceDate!==null)dated++;}
 console.log('NBA_INJURY_SCHEMA_PROBE',JSON.stringify({status:report.status,reason:report.reason??null,groups:report.teams?.size??0,entries:report.entries??0,missingIdentity:report.missingIdentity??null,recognized,dated,keys:keys(payload),groupKeys:keys(g),rowKeys:keys(e),athleteKeys:keys(e?.athlete),requests:1,gameSpecificAvailabilityVerified:false}));
 if(report.status!=='INJURY_SCHEMA_OBSERVED')process.exitCode=1;
})().catch(()=>{console.log('NBA_INJURY_SCHEMA_PROBE',JSON.stringify({status:'SOURCE_UNAVAILABLE',gameSpecificAvailabilityVerified:false}));process.exitCode=1;});
