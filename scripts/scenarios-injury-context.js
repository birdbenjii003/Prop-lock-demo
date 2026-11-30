'use strict';
function scenarioInjuryContext(snapshot,identity,player,roster,now=Date.now()){
 const base={status:'UNAVAILABLE',player:null,teammates:[],projection_enabled:false,notice:'Individual report timestamps and kickoff participation are unverified.'};
 if(identity?.status!=='ID_CORROBORATED'||!scenarioRosterIsFresh(identity,now)||identity.team!==player.team||identity.gsisId!==scenarioGsisId(player))return {...base,reason:'Current player identity not corroborated.'};
 const fetched=Date.parse(snapshot?.fetchedAt);
 if(snapshot?.schemaVersion!==1||snapshot.sport!=='NFL'||snapshot.type!=='injuries'||snapshot.source!=='ESPN'||!Array.isArray(snapshot.injuries)||snapshot.injuries.length!==snapshot.count||!Array.isArray(snapshot.teamsReported)||!snapshot.teamsReported.includes(player.team)||!Number.isFinite(fetched)||fetched>now+60000||now-fetched>6*3600000)return {...base,reason:'Injury snapshot missing, invalid or older than six hours.'};
 const athletes=scenarioRosterCandidates(roster),ids=new Map();
 for(const a of athletes){const id=String(a.id||'');if(!/^\d+$/.test(id))continue;ids.set(id,ids.has(id)?null:a);}
 const rows=snapshot.injuries.filter(r=>r.team===player.team),counts=new Map();
 for(const r of snapshot.injuries){const id=String(r.espnId||'');counts.set(id,(counts.get(id)||0)+1);}
 const linked=rows.filter(r=>{
 const id=String(r.espnId||''),a=ids.get(id);
 return /^\d+$/.test(id)&&counts.get(id)===1&&a&&r.rosterEvidence==='ROSTER_MATCH'&&['ATHLETE_PROFILE_LINK','ATHLETE_ID'].includes(r.espnIdEvidence)&&typeof r.displayName==='string'&&scenarioNormalizePersonName(r.displayName)===scenarioNormalizePersonName(a.fullName||a.displayName)&&typeof r.designation==='string'&&r.designation.trim().length>0&&r.designation.length<=80;
 }).map(r=>({id:String(r.espnId),name:r.displayName,designation:r.designation}));
 return {...base,status:'SNAPSHOT_CONTEXT_ONLY',fetchedAt:snapshot.fetchedAt,player:linked.find(r=>r.id===identity.espnId)||null,teammates:linked.filter(r=>r.id!==identity.espnId&&/^(out|doubtful|questionable|injured reserve|ir|pup|suspended)$/i.test(r.designation.trim())),linkedCount:linked.length,reportedCount:rows.length};
}
function scenarioInjuryContextText(r){
 if(!r||r.status!=='SNAPSHOT_CONTEXT_ONLY')return r?.reason||'Injury evidence unavailable.';
 return 'ESPN snapshot retrieved '+r.fetchedAt+'. Player designation: '+(r.player?r.player.designation:'Unavailable; no matched report does not mean healthy')+'. Teammate designations flagged: '+(r.teammates.map(t=>t.name+' — '+t.designation).join('; ')||'None in matched records; coverage may be incomplete')+'. Matched '+r.linkedCount+'/'+r.reportedCount+' reported team entries. '+r.notice+' Workload redistribution and injury adjustments are not estimated.';
}
