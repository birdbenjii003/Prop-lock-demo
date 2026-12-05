'use strict';
// Diagnostic snapshots only. No publication or projection adjustment.
function nbaInjuryRefresh(previous,current,{now=Date.now()}={}){
 const fail=reason=>({status:'UNAVAILABLE',reason,changes:[],snapshot:null,publicationEnabled:false});
 const valid=x=>x?.status==='CANDIDATE_MATCHED'&&x.publicationEnabled===false&&x.snapshot?.provider==='NBA_OFFICIAL'&&x.snapshot.reportSubmitted===true&&typeof x.snapshot.gameId==='string'&&/^\d+$/.test(x.snapshot.gameId)&&Array.isArray(x.snapshot.entries)&&/^[a-f0-9]{64}$/.test(x.provenance?.sha256||'')&&Number.isFinite(Date.parse(x.snapshot.reportedAt))&&Number.isFinite(Date.parse(x.snapshot.fetchedAt))&&Date.parse(x.snapshot.reportedAt)<=Date.parse(x.snapshot.fetchedAt)&&Date.parse(x.snapshot.fetchedAt)<=now&&x.snapshot.entries.every(e=>typeof e.playerId==='string'&&/^\d+$/.test(e.playerId)&&typeof e.name==='string'&&e.name.trim()&&['OUT','DOUBTFUL','QUESTIONABLE','PROBABLE','AVAILABLE'].includes(e.status))&&new Set(x.snapshot.entries.map(e=>e.playerId)).size===x.snapshot.entries.length;
 if(!Number.isFinite(now)||!valid(current)||now-Date.parse(current.snapshot.reportedAt)>3600000||now-Date.parse(current.snapshot.fetchedAt)>3600000)return fail('CURRENT_REPORT_UNVERIFIED_OR_STALE');
 const base={snapshot:current,publicationEnabled:false,changes:[]};
 if(previous==null)return {...base,status:'BASELINE'};
 if(!valid(previous))return fail('PREVIOUS_REPORT_INVALID');
 const a=previous.snapshot,b=current.snapshot;
 if(['gameId','team','opponent','gameStart'].some(k=>a[k]!==b[k]))return fail('CONTEXT_CHANGED');
 const delta=Date.parse(b.reportedAt)-Date.parse(a.reportedAt);
 if(delta<0)return fail('REPORT_REGRESSION');
 if(delta===0){
  if(previous.provenance.sha256!==current.provenance.sha256||JSON.stringify(a.entries)!==JSON.stringify(b.entries))return fail('CONFLICTING_REPORT_VERSION');
  return {...base,status:'UNCHANGED'};
 }
 if(previous.provenance.sha256===current.provenance.sha256)return fail('REPORT_DIGEST_REUSED');
 const old=new Map(a.entries.map(e=>[e.playerId,e])),next=new Map(b.entries.map(e=>[e.playerId,e]));
 const changes=[];
 for(const [id,e] of next){const p=old.get(id);if(p&&p.name!==e.name)return fail('PLAYER_IDENTITY_CHANGED');if(!p||p.status!==e.status)changes.push({playerId:id,previous:p?.status??null,current:e.status,type:p?'STATUS_CHANGED':'NEWLY_LISTED'});}
 for(const [id,e] of old)if(!next.has(id))changes.push({playerId:id,previous:e.status,current:null,type:'NO_LONGER_LISTED'});
 return {...base,status:'REFRESHED',changes};
}
module.exports={nbaInjuryRefresh};
