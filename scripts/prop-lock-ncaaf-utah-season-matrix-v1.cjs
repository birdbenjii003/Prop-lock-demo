'use strict';
// Pilot: one team-season source confirms participation, not snaps or player INT attribution.
const fs=require('node:fs'),{loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{indexGame}=require('./prop-lock-ncaaf-school-identity.cjs'),{sourceTeamStats}=require('./ncaaf-trait-match.cjs'),{played}=require('./prop-lock-ncaaf-turnover-budget-shadow-v1.cjs');
const m=require('./prop-lock-ncaaf-utah-season-matrix-v1.json'),norm=x=>typeof x==='string'?x.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,''):'',read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8'));
function roles(rows,tokens,column){
 const starters=rows.filter(r=>r.states[column]==='START'),mapped=[],unresolved=[];
 for(const token of tokens){const pieces=token.split(' '),last=norm(pieces.at(-1)),initial=pieces.length>1?norm(pieces[0]):null,hit=starters.filter(r=>{const w=r.name.split(/\s+/);return norm(w.at(-1))===last&&(!initial||norm(w[0])?.startsWith(initial));});if(hit.length===1&&!mapped.includes(hit[0]))mapped.push(hit[0]);else unresolved.push(token);}
 return {mapped,unresolved,sourceStarters:starters.length};
}
function audit(g,raw,rows,s,matrix,i){
 const team=m.team,opp=g.home===team?g.away:g.home,stats=sourceTeamStats(raw,g),ids=indexGame(g,raw),teamRows=rows.filter(r=>r.team===team),byId=new Map(teamRows.map(r=>[r.playerId,r])),role=roles(matrix,s[6],i);
 const statuses={},exact=[],matchedActive=new Set(),dups=new Set(),positiveConflicts=[];
 const bump=k=>statuses[k]=(statuses[k]??0)+1;
 for(const p of matrix){const state=p.states[i],hits=ids.filter(r=>r.team===team&&r.names.has(norm(p.name))&&r.jerseys.size===1&&r.jerseys.has(p.jersey));const r=hits.length===1?hits[0]:null,row=r?byId.get(r.id):null;
  if(state==='NOT_LISTED_PLAYING'){if(row&&played(row))positiveConflicts.push({name:p.name,playerKey:row.playerKey,reason:'MATRIX_DNP_VS_POSITIVE_ACTION'});continue;}
  if(!r||r.notPlayed||!row){bump(hits.length>1?'AMBIGUOUS_IDENTITY':r?.notPlayed?'ARCHIVE_DNP_CONFLICT':r?'IDENTITY_WITHOUT_NORMALIZED_ROW':'MISSING_EXACT_SAME_GAME_IDENTITY');continue;}
  if(matchedActive.has(row.playerKey)){dups.add(row.playerKey);continue;}matchedActive.add(row.playerKey);bump('EXACT_ACTIVE');exact.push({gameId:g.id,team,date:g.date,playerKey:row.playerKey,role:role.mapped.includes(p)?'DEFENSE_STARTER':state==='START'?'STARTER_UNIT_UNRESOLVED':'LISTED_PARTICIPANT'});
 }
 const missingPositive=teamRows.filter(r=>played(r)&&!matchedActive.has(r.playerKey)).map(r=>({name:r.name,playerKey:r.playerKey}));
 const ints=teamRows.filter(r=>r.stats['Defensive Interceptions']>0),totalInts=ints.reduce((a,r)=>a+r.stats['Defensive Interceptions'],0),yardage=ints.every(r=>Number.isSafeInteger(r.stats['Interception Yards']))?ints.reduce((a,r)=>a+r.stats['Interception Yards'],0):null;
 const sourceTotalsMatch=stats?.teams[opp]?.['Team interceptions thrown']===s[4]&&totalInts===s[4]&&yardage===s[5];
 return {gameId:g.id,date:g.date,sourceOpponent:s[1],listedActive:matrix.filter(r=>r.states[i]!=='NOT_LISTED_PLAYING').length,sourceStarts:role.sourceStarters,sourceDefenseSlotsMapped:role.mapped.length,unresolvedDefenseTokens:role.unresolved,exactActive:exact.length,exactDefenseStarters:exact.filter(r=>r.role==='DEFENSE_STARTER').length,statuses,positiveConflicts,missingPositive,duplicateMatches:[...dups],teamInterceptionTotals:{sourceCount:s[4],sourceYards:s[5],archiveCount:totalInts,archiveYards:yardage,opponentThrown:stats?.teams[opp]?.['Team interceptions thrown']??null,sourceTotalsMatch},positiveInterceptors:ints.map(r=>({playerKey:r.playerKey,name:r.name,listedExact:matchedActive.has(r.playerKey)})),exact};
}
function run(){
 const a=loadAll(),p=read('interception-identity-panel-v1'),matrix=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),target=p.panels.find(x=>x.year===2025).teams.find(x=>x.team===m.team);
 if(target.gameIds.length!==11||matrix.columns.length!==12||matrix.rows.length<60||m.games.length!==12)throw Error('PILOT_SCOPE');
 const results=[];for(const id of target.gameIds){const {g,raw,rows}=archiveGame(a,id),teams=raw.header.competitions[0].competitors,ours=teams.find(t=>t.team.id===m.team),other=teams.find(t=>t.team.id!==m.team);if(!ours||!other)throw Error('GAME_ID_CONFLICT');
  const names=[other.team.location,other.team.name,other.team.displayName,other.team.shortDisplayName,other.team.abbreviation].map(norm),indices=m.games.map((s,i)=>({s,i})).filter(({s})=>names.includes(norm(s[1]))&&Number(ours.score)===s[2]&&Number(other.score)===s[3]&&[0,86400000].includes(Date.parse(g.date)-Date.parse(s[0])));if(indices.length!==1)throw Error('SCHOOL_SCHEDULE_IDENTITY:'+id+':'+g.date+':'+other.team.displayName);
  results.push(audit(g,raw,rows,indices[0].s,matrix.rows,indices[0].i));
 }
 const report={contract:'ncaaf-utah-season-matrix-v1',source:m.url,team:m.team,schoolMatrixPlayers:matrix.rows.length,sourceColumns:matrix.columns.length,retainedGames:results.length,teamInterceptionTotalsReconciled:results.filter(r=>r.teamInterceptionTotals.sourceTotalsMatch).length,exactIdentityRows:results.reduce((n,r)=>n+r.exactActive,0),listedActiveRows:results.reduce((n,r)=>n+r.listedActive,0),exactDefensiveStarterRows:results.reduce((n,r)=>n+r.exactDefenseStarters,0),fullSourceStarterRows:results.reduce((n,r)=>n+r.sourceStarts,0),gamesWithElevenDefensiveSlots:results.filter(r=>r.sourceDefenseSlotsMapped===11).length,results:results.map(({exact,...r})=>r),canonicalScopesChanged:0,verifiedOutcomesAdded:0,paidRequests:0,projection_enabled:false,calibrationVerified:false,limitations:['Official postgame participation matrix and starter list, not verified defensive snap or assignment counts.','Team interception count/yard reconciliation does not verify every individual return or interception TD. No zero is inferred or new player outcome written.','Only game/date/team/name/jersey exact identities accepted. Unmatched listed players and unresolved role abbreviations withheld.']};
 fs.writeFileSync('.ncaaf-school-evidence/utah-season-matrix-v1.json',JSON.stringify({report,exact:results.flatMap(r=>r.exact)}));console.log('NCAAF_UTAH_SEASON_MATRIX_V1',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}module.exports={roles};
