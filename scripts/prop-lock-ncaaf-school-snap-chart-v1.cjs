'use strict';
const fs=require('node:fs'),crypto=require('node:crypto'),cp=require('node:child_process');
const norm=x=>String(x).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const TEAM='228';
const sources=[
 {year:2024,url:'https://data.clemsontigers.com/pdf/football/2024-25/ClemsonFBStats.pdf',sha:'016e72f354327275bcc594547ae5d72f14fb25eef4674c55874493ecfed707fa',games:[
 ['Georgia','08-31','61',3,34],['Appalachian State','09-07','2026',66,20],['NC State','09-21','152',59,35],['Stanford','09-28','24',40,14],['Florida State','10-05','52',29,13],['Wake Forest','10-12','154',49,14],['Virginia','10-19','258',48,31],['Louisville','11-02','97',21,33],['Virginia Tech','11-09','259',24,14],['Pittsburgh','11-16','221',24,20],['The Citadel','11-23','2643',51,14],['South Carolina','11-30','2579',14,17],['SMU','12-07','2567',34,31],['Texas','12-21','251',24,38]]},
 {year:2025,url:'https://data.clemsontigers.com/pdf/football/2025-26/ClemsonFBStats.pdf',sha:'28d52dc23eb8119a21cfa7f5951cdef3518e21bc766f8146e9e36e07e39bc677',games:[
 ['LSU','08-30','99',10,17],['Troy','09-06','2653',27,16],['Georgia Tech','09-13','59',21,24],['Syracuse','09-20','183',21,34],['North Carolina','10-04','153',38,10],['Boston College','10-11','103',41,10],['SMU','10-18','2567',24,35],['Duke','11-01','150',45,46],['Florida State','11-08','52',24,10],['Louisville','11-14','97',20,19],['Furman','11-22','231',45,10],['South Carolina','11-29','2579',28,14],['Penn State','12-27','213',10,22]]}
];
const snapToken=x=>/^\*?\d{1,3}$/.test(x)?Number(x.replace('*','')):null;
function parse(text,source){
 if(!text.includes('non-special-team snaps')||!text.includes(source.year+' CLEMSON FOOTBALL'))throw Error('SCHOOL_SCOPE');
 const lines=text.split(/\r?\n/).map(x=>x.trim()),opps=source.games.map(g=>g[0]),rows=[],roster=[],diagnostics={},inc=k=>diagnostics[k]=(diagnostics[k]??0)+1;
 let group=null,seen=new Set(),participation=false;
 for(const line of lines){
  if(/^PARTICIPATION(?: \(CONT.D\))?$/.test(line)){participation=true;group=null;continue;}
  if(line.startsWith('* - start;')||line==='GAME-BY-GAME STARTERS')participation=false;
  if(participation){
   const m=line.match(/^(\d{1,2})\s+(.+?),\s*([A-Z/]+)\s+(.+)$/);
   if(m){
    const tokens=m[4].split(/\s+/),n=opps.length;
    if(tokens.length!==n+3||!tokens.slice(0,n).every(x=>snapToken(x)!==null||/^(ST|-+)$/.test(x))||!/^\d+$/.test(tokens[n])||!tokens.slice(n+1).every(x=>/^\d+-\d+$/.test(x))){inc('PARTICIPATION_ROW_PARSE_WITHHELD');continue;}
    const values=tokens.slice(0,n).map(x=>snapToken(x)??0);
    if(values.reduce((a,b)=>a+b,0)!==Number(tokens[n])){inc('PARTICIPATION_SEASON_TOTAL_CONFLICT');continue;}
    roster.push({jersey:Number(m[1]),name:m[2],position:m[3],values});
   }
   continue;
  }
  if(/^(DEFENSIVE LINE|LINEBACKERS|DEFENSIVE BACKS)\s+#/.test(line)){
   if(group&&seen.size!==opps.length)throw Error('INCOMPLETE_CHART_GROUP');
   group=[...line.matchAll(/#(\d{1,2})\s+([^#]+?)\s*\(([A-Z/]+)\)/g)].map(m=>({jersey:Number(m[1]),surname:m[2].trim(),position:m[3]}));
   if(!group.length)throw Error('CHART_HEADER');seen=new Set();continue;
  }
  if(!group)continue;
  if(line.startsWith('TOTALS')){
   if(seen.size!==opps.length)throw Error('INCOMPLETE_CHART_GROUP');group=null;continue;
  }
  const i=opps.indexOf([...opps].sort((a,b)=>b.length-a.length).find(x=>line.startsWith(x+' ')));if(i<0)continue;
  if(seen.has(i))throw Error('DUPLICATE_CHART_GAME');seen.add(i);
  const t=line.slice(opps[i].length).trim().split(/\s+/);
  if(t.length!==4*group.length){inc('CHART_ROW_PARSE_WITHHELD');continue;}
  for(let j=0;j<group.length;j++){
   const v=t.slice(j*4,j*4+4),snaps=snapToken(v[0]);if(snaps===null){if(!['DNP','NWT'].includes(v[0]))inc('UNRECOGNIZED_CHART_SNAP');continue;}
   if(snaps===0)continue;
   if(snaps>300||!/^\d+$/.test(v[1])){inc('INVALID_CHART_COUNT');continue;}
   rows.push({...group[j],gameIndex:i,snaps,schoolTackles:Number(v[1])});
  }
 }
 if(!rows.length||!roster.length)throw Error('EMPTY_SOURCE');
 const records=[],withheld=[],keys=new Set();
 for(const r of rows){
  const parts=r.surname.split(/\s+/),last=norm(parts.at(-1)),first=parts.length>1?norm(parts[0]):null;
  const hits=roster.filter(x=>{const n=x.name.trim().split(/\s+/);if(/^(?:Jr\.?|Sr\.?|II|III|IV)$/i.test(n.at(-1)))n.pop();return x.jersey===r.jersey&&norm(n.at(-1))===last&&(!first||norm(n[0]).startsWith(first))&&/^(?:DE|DT|DL|LB|CB|DB|S)(?:\/.*)?$/.test(x.position);});
  if(hits.length!==1){inc('SCHOOL_FULL_NAME_OR_JERSEY_UNRESOLVED');withheld.push({...r,reason:'SCHOOL_FULL_NAME_OR_JERSEY_UNRESOLVED',candidateNames:hits.map(x=>x.name)});continue;}
  const p=hits[0];if(p.values[r.gameIndex]!==r.snaps){inc('SCHOOL_TWO_TABLE_SNAP_CONFLICT');withheld.push({...r,name:p.name,participationSnaps:p.values[r.gameIndex],reason:'SCHOOL_TWO_TABLE_SNAP_CONFLICT'});continue;}
  const k=JSON.stringify([r.gameIndex,p.jersey,norm(p.name)]);if(keys.has(k))throw Error('DUPLICATE_SCHOOL_SNAP');keys.add(k);
  records.push({gameIndex:r.gameIndex,jersey:p.jersey,name:p.name,position:p.position,snaps:r.snaps,schoolTackles:r.schoolTackles});
 }
 return {year:source.year,sourcePositiveRows:rows.length,schoolCrosscheckedRows:records.length,diagnostics,records,withheld};
}
function readSource(path,source){
 const data=fs.readFileSync(path);if(crypto.createHash('sha256').update(data).digest('hex')!==source.sha)throw Error('SOURCE_HASH_CHANGED:'+source.year);
 const p=cp.spawnSync('pdftotext',['-layout',path,'-'],{encoding:'utf8',maxBuffer:5e6});if(p.status!==0)throw Error('PDF_EXTRACTION_FAILED');
 return parse(p.stdout,source);
}
function resolve(observation,game,raw,rows,indexGame){
 const ids=indexGame(game,raw),name=norm(observation.name),own=ids.filter(x=>x.team===TEAM&&x.names.has(name)),jersey=x=>x.jerseys.size===1&&x.jerseys.has(observation.jersey);
 if(own.length!==1||own[0].notPlayed||!jersey(own[0])||ids.some(x=>x.team!==TEAM&&x.names.has(name)&&jersey(x)))return {status:'ESPN_SAME_GAME_IDENTITY_WITHHELD'};
 const id=own[0].id,matches=rows.filter(x=>x.team===TEAM&&x.gameId===game.id&&x.playerId===id&&x.playerKey==='ncaaf:espn:'+id);
 if(matches.length!==1)return {status:'NORMALIZED_APPEARANCE_MISSING'};
 const r=matches[0];
 // School film/coach chart statistics can disagree with official NCAA box counts; do not rewrite outcomes.
 return {status:'SCHOOL_CHART_SNAP_IDENTITY_LINKED',playerKey:r.playerKey,gameId:game.id,date:game.date,team:TEAM,opponent:r.opponent,individualDefensiveSnaps:observation.snaps,snapShare:null,schoolTackles:observation.schoolTackles,officialTackles:r.stats['Total Tackles']??null,officialTackleAgreement:r.stats['Total Tackles']===observation.schoolTackles,independentSnapChartVerified:false,eligibleForCalibration:false};
}
function resolveSeason(observation,game,local,season){
 const name=norm(observation.name),same=x=>x.names.has(name),jersey=x=>x.jerseys.size===1&&x.jerseys.has(observation.jersey);
 const own=local.filter(x=>x.team===TEAM&&same(x));
 if(local.some(x=>x.team!==TEAM&&same(x)&&jersey(x)))return {status:'CROSS_TEAM_CONFLICT'};
 if(own.length>1||own.some(x=>x.notPlayed||x.jerseys.size&&!jersey(x)))return {status:'SAME_GAME_CONTRADICTION'};
 const scope=season.filter(x=>x.team===TEAM&&same(x)),ids=new Set(scope.map(x=>x.id));
 if(ids.size!==1)return {status:ids.size?'SEASON_ID_AMBIGUOUS':'SEASON_EXACT_NAME_NOT_FOUND'};
 if(scope.some(x=>x.jerseys.size&&!jersey(x)))return {status:'SEASON_JERSEY_CONFLICT'};
 const id=[...ids][0],proof=[...new Map(scope.filter(x=>x.gameId!==game.id&&!x.notPlayed&&jersey(x)&&x.normalized).map(x=>[x.gameId,{gameId:x.gameId,date:x.date}])).values()].sort((a,b)=>a.date.localeCompare(b.date));
 if(own.length&&own[0].id!==id)return {status:'SAME_GAME_ID_CONFLICT'};
 if(proof.length<2)return {status:'INSUFFICIENT_EXACT_SEASON_PROOF'};
 return {status:'SCHOOL_CHART_STABLE_SEASON_ID_SHADOW',playerKey:'ncaaf:espn:'+id,proof,priorOnly:proof.filter(x=>x.date<game.date).length>=2,individualDefensiveSnaps:observation.snaps,snapShare:null,independentSnapChartVerified:false,eligibleForCalibration:false};
}
function run(paths){
 const {loadAll,archiveGame}=require('./prop-lock-ncaaf-gamebook-participation-v1.cjs'),{indexGame}=require('./prop-lock-ncaaf-school-identity.cjs'),a=loadAll(),output=[],summary=[];
 for(let j=0;j<sources.length;j++){
  const src=sources[j],parsed=readSource(paths[j],src),counts={},recoveryCounts={},missing=[],gameCoverage=[],season=[];
  for(const game of a[src.year].games.filter(g=>[g.home,g.away].includes(TEAM))){const x=archiveGame(a,game.id);const normalized=new Set(x.rows.filter(r=>r.team===TEAM).map(r=>r.playerId));season.push(...indexGame(x.g,x.raw).filter(r=>r.team===TEAM).map(r=>({...r,normalized:normalized.has(r.id)})));}
  for(let i=0;i<src.games.length;i++){
   const [name,date,opp,sc,os]=src.games[i],target=src.year+'-'+date,obs=parsed.records.filter(r=>r.gameIndex===i);
   const games=a[src.year].games.filter(g=>g.date===target&&[g.home,g.away].includes(TEAM)&&[g.home,g.away].includes(opp));
   if(games.length!==1){missing.push({date:target,opponent:name,rows:obs.length,reason:'ARCHIVE_GAME_UNAVAILABLE'});continue;}
   const {g,raw,rows}=archiveGame(a,games[0].id),c=raw.header?.competitions?.[0]?.competitors;
   if(!Array.isArray(c)||Number(c.find(x=>x.team.id===TEAM)?.score)!==sc||Number(c.find(x=>x.team.id===opp)?.score)!==os)throw Error('GAME_SCORE_CONFLICT:'+target);
   let linked=0,shadow=0;for(const r of obs){const q=resolve(r,g,raw,rows,indexGame);counts[q.status]=(counts[q.status]??0)+1;if(q.playerKey){linked++;output.push({...q,source:src.url,sourceSha256:src.sha,name:r.name,jersey:r.jersey,position:r.position,publishedAfterSeason:true});}else{const v=resolveSeason(r,g,indexGame(g,raw),season);recoveryCounts[v.status]=(recoveryCounts[v.status]??0)+1;if(v.playerKey){shadow++;output.push({...v,gameId:g.id,date:g.date,team:TEAM,opponent:opp,source:src.url,sourceSha256:src.sha,name:r.name,jersey:r.jersey,position:r.position,publishedAfterSeason:true,officialStatRowAdded:false});}}}
   gameCoverage.push({gameId:g.id,date:g.date,schoolRows:obs.length,linked,shadow});
  }
  summary.push({year:src.year,schoolGames:src.games.length,...Object.fromEntries(Object.entries(parsed).filter(([k])=>['sourcePositiveRows','schoolCrosscheckedRows','diagnostics'].includes(k))),retainedGames:gameCoverage.length,gameCoverage,missing,identityCounts:counts,recoveryCounts});
 }
 if(new Set(output.map(r=>JSON.stringify([r.gameId,r.team,r.playerKey]))).size!==output.length)throw Error('DUPLICATE_LINKED_SNAP_ID');
 const report={contract:'ncaaf-school-snap-chart-v2',source:'Clemson official season statistics, two-table cross-check',sourceRequests:2,paidRequests:0,schoolTeams:1,linkedRows:output.filter(r=>r.status==='SCHOOL_CHART_SNAP_IDENTITY_LINKED').length,shadowRows:output.filter(r=>r.status==='SCHOOL_CHART_STABLE_SEASON_ID_SHADOW').length,linkedGames:new Set(output.map(r=>r.gameId)).size,independentlyVerifiedRows:0,canonicalSnapRows:0,verifiedOutcomesAdded:0,projection_enabled:false,calibrationVerified:false,limitedRetrospectiveCoverage:true,summary};
 fs.mkdirSync('.ncaaf-school-evidence',{recursive:true});fs.writeFileSync('.ncaaf-school-evidence/school-snap-chart-v2.json',JSON.stringify({report,rows:output}));console.log('NCAAF_SCHOOL_SNAP_CHART_V2',JSON.stringify(report));
}
if(require.main===module){try{if(process.argv[2]==='parse'){for(let i=0;i<sources.length;i++){const p=readSource(process.argv[i+3],sources[i]);console.log(JSON.stringify({...p,records:undefined}));}}else run(process.argv.slice(2));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={parse,readSource,resolve,resolveSeason,sources};
