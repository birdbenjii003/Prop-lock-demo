'use strict';
const fs=require('node:fs'),path=require('node:path');
const {sourceTeamStats}=require('./ncaaf-trait-match.cjs');
const {loadRoleEvidence}=require('./ncaaf-defensive-usage-context.cjs');
const {loadSchoolUsage}=require('./ncaaf-school-usage-context.cjs');
// Explicit full archive only. No fetch or cache population occurs in this loader.
function loadResearchArchive(){
 const {loadAll}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs');
 const {manifest,extension}=require('./prop-lock-ncaaf-school-snap-chart-v3.cjs');
 const {normalize}=require('./ncaaf-stat-foundation.cjs');
 const a=loadAll(),games=[],rows=[],sourceEvidence=new Map(),seen=new Set(),rowKeys=new Set();
 const add=(g,raw)=>{
  if(seen.has(g.id))throw Error('DUPLICATE_RESEARCH_GAME:'+g.id);
  seen.add(g.id);games.push(g);
  const source=sourceTeamStats(raw,g);if(source)sourceEvidence.set(g.id,source);
 };
 for(const year of [2024,2025]){
  const arc=a[year];rows.push(...arc.rows);
  for(const g of arc.games){const dir=g.id==='401752786'?'.ncaaf-rivalry-2025':arc.dir;add(g,JSON.parse(fs.readFileSync(path.join(dir,'game-'+g.id+'.json'),'utf8')));}
 }
 for(const m of manifest){const {g,raw,rows:extra}=extension(JSON.parse(fs.readFileSync(path.join('.ncaaf-snap-chart-input-v3','game-'+m[0]+'.json'),'utf8')),m,normalize);add(g,raw);rows.push(...extra);}
 for(const r of rows){const k=r.playerKey+'|'+r.gameId;if(!seen.has(r.gameId)||rowKeys.has(k))throw Error('DUPLICATE_OR_ORPHAN_RESEARCH_ROW:'+k);rowKeys.add(k);}
 if(games.length!==1328)throw Error('FULL_RESEARCH_ARCHIVE_REQUIRED');
 games.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 return {rows,games,sourceEvidence,defensiveRoleEvidence:loadRoleEvidence(),schoolSnapEvidence:loadSchoolUsage()};
}
module.exports={loadResearchArchive};
