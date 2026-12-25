'use strict';
// Schedule-only panel inventory and exact unresolved interception identity diagnosis.
// No source collecting or canonical outcomes. Design selected before evaluating player events.
const fs=require('node:fs'),crypto=require('node:crypto'),{loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{indexGame}=require('./prop-lock-ncaaf-school-identity.cjs');
const read=p=>JSON.parse(fs.readFileSync('.ncaaf-school-evidence/'+p+'.json','utf8')),hash=s=>crypto.createHash('sha256').update(s).digest('hex');
function panel(games,year,n=8){
 const by=new Map();for(const g of games)for(const t of [g.home,g.away]){const a=by.get(t)??[];a.push(g);by.set(t,a);}
 // Schedule coverage only. Frozen salt; no stat values, player IDs or outcomes used.
 const choices=[...by].filter(([,a])=>a.length>=10&&new Set(a.map(g=>g.date)).size===a.length).sort((a,b)=>hash('prop-lock-ncaaf-schedule-panel-v1:'+year+':'+a[0]).localeCompare(hash('prop-lock-ncaaf-schedule-panel-v1:'+year+':'+b[0])));
 const teams=choices.slice(0,n).map(([team,a])=>({team,gameIds:a.slice().sort((x,y)=>x.date.localeCompare(y.date)||x.id.localeCompare(y.id)).map(g=>g.id)}));
 return {year,eligibleTeams:choices.length,teams,gameIds:[...new Set(teams.flatMap(t=>t.gameIds))].sort()};
}
function diagnose(a){
 const {g,raw,rows}=archiveGame(a,'401752673'),ids=indexGame(g,raw),team='2572';
 const names=ids.filter(r=>r.team===team&&([...r.names].some(n=>n.includes('montgomery'))||r.jerseys.has(17))).map(r=>({id:r.id,names:[...r.names],jerseys:[...r.jerseys],notPlayed:r.notPlayed,normalized:rows.filter(x=>x.team===team&&x.playerId===r.id).map(x=>({name:x.name,playerKey:x.playerKey,interceptions:x.stats['Defensive Interceptions']??null,interceptionYards:x.stats['Interception Yards']??null,interceptionTDs:x.stats['Interception TDs']??null}))}));
 const rawPositive=rows.filter(r=>r.team===team&&r.stats['Defensive Interceptions']>0).map(r=>({name:r.name,playerId:r.playerId,playerKey:r.playerKey,interceptions:r.stats['Defensive Interceptions'],interceptionYards:r.stats['Interception Yards']??null,interceptionTDs:r.stats['Interception TDs']??null}));
 return {gameId:g.id,team,source:{name:'Michael Montgomery',jersey:17,interceptions:1,interceptionYards:0,interceptionTDs:0,officialRoster:'https://southernmiss.com/sports/football/roster/michael-montgomery/10165',officialGame:'https://southernmiss.com/news/2025/8/30/football-falls-to-mississippi-state-in-season-opener'},nameOrJerseyCandidates:names,archivePositiveRows:rawPositive,rawSummaryKeys:Object.keys(raw).sort(),rawBoxKeys:Object.keys(raw.boxscore??{}).sort()};
}
function run(){
 const a=loadAll(),pilot=read('interception-source-pilot-v1'),school=read('school-turnover-totals-v1'),last=read('final-fumble-books-v1');if(pilot.games!==5||pilot.reconciledSides!==9||school.report.verified!==145||last.report.verified!==8)throw Error('BASELINE_SCOPE_DRIFT');
 const known=new Set([...school.reports.map(r=>r.id),...last.reports.map(r=>r.id),...pilot.results.filter(r=>r.reason==='FIELD_TOTALS_AND_IDENTITY_RECONCILED').map(r=>r.gameId)]),all=[];
 for(const year of [2024,2025]){const x=panel(a[year].games,year);if(x.teams.length!==8)throw Error('PANEL_SCHEDULE_SCOPE');const names=new Map();for(const id of x.gameIds){const {raw,g}=archiveGame(a,id);const teams=raw.header.competitions[0].competitors.map(c=>({id:c.team.id,name:c.team.displayName}));teams.forEach(t=>names.set(t.id,t.name));}
  all.push({...x,teams:x.teams.map(t=>({...t,name:names.get(t.team),existingSchoolTeamTotalGames:t.gameIds.filter(id=>known.has(id)).length})),knownSchoolTeamTotalGames:x.gameIds.filter(id=>known.has(id)).length,missingSchoolTeamTotalGames:x.gameIds.filter(id=>!known.has(id)).length});
 }
 const report={contract:'ncaaf-interception-identity-panel-v1',identity:diagnose(a),panels:all,sourceRequests:0,paidRequests:0,canonicalScopesChanged:0,verifiedOutcomesAdded:0,projection_enabled:false,calibrationVerified:false,limitations:['Schedule-only deterministic team-season panel from retained games (at least ten unique dates), not a random sample of all NCAA schools or prospective holdout.','School team-total availability is not independent player participation or confirmed full-game table coverage.','Unresolved identities remain withheld; panel frozen before stat evaluation. No new source collection.']};
 fs.writeFileSync('.ncaaf-school-evidence/interception-identity-panel-v1.json',JSON.stringify(report));console.log('NCAAF_INTERCEPTION_IDENTITY_PANEL_V1',JSON.stringify(report));
}
if(require.main===module)try{run();}catch(e){console.error(e.message);process.exitCode=1;}module.exports={panel};
