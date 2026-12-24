'use strict';
const fs=require('node:fs');
const {loadAll,plan}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
const key=r=>[r.gameId,r.team,r.playerId].join('|');
function make(){
 const a=loadAll(),p=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/gamebook-expansion-v19.json','utf8')),q=JSON.parse(fs.readFileSync('.ncaaf-school-evidence/participation-gamebook-v2.json','utf8'));
 plan(a,p);
 if(q.report?.contract!=='ncaaf-school-participation-gamebook-v2'||q.report.verifiedOutcomesAdded!==0||q.report.projection_enabled!==false||q.report.parsedGameReports!==117)throw Error('PARTICIPATION_CACHE_REQUIRED');
 const current=a[2025],valid=new Map(current.games.map(g=>[g.id,g]));
 const games=current.games.map(g=>({gameId:g.id,home:g.home,away:g.away}));
 const box=current.rows.filter(r=>Object.values(r.stats).some(x=>Number.isFinite(x)&&x!==0)).map(r=>({gameId:r.gameId,team:r.team,playerId:r.playerId}));
 const official=q.matches.filter(r=>r.date.startsWith('2025')).map(r=>({gameId:r.gameId,team:r.team,playerId:r.playerKey.replace(/^ncaaf:espn:/,''),role:r.participationRole}));
 const reports=q.report.byGame.filter(r=>r.date.startsWith('2025')&&r.substitutesComplete).map(r=>({gameId:r.gameId,listed:r.listed}));
 for(const r of [...box,...official]){if(!valid.has(r.gameId)||![valid.get(r.gameId).home,valid.get(r.gameId).away].includes(r.team)||!/^\d+$/.test(r.playerId))throw Error('PLAYER_SCOPE_CONFLICT');}
 if(new Set(box.map(key)).size!==box.length||new Set(official.map(key)).size!==official.length)throw Error('DUPLICATE_WITNESS');
 return {games,box,official,reports};
}
if(require.main===module)try{fs.writeFileSync(process.argv[2],JSON.stringify(make()));}catch(e){console.error(e.message);process.exitCode=1;}