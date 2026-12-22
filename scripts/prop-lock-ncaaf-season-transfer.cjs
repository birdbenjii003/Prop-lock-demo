'use strict';
// Retrospective season-transfer benchmark. No cross-season player histories,
// no actual market lines, no independent prospective validation.
const fs=require('node:fs'),path=require('node:path');
const {DATES,readPriorSchedules}=require('./prop-lock-ncaaf-season-expansion.cjs');
const {loadNormalized}=require('./ncaaf-history-expansion.cjs');
const {plan,fill}=require('./prop-lock-ncaaf-calibration-coverage.cjs');
const {buildCases,evaluate}=require('./prop-lock-multisport-calibration.cjs');
const TARGET=158,MAX_NEW=96;
const stages=Object.freeze({1:Object.freeze({target:158,minimumBefore:62,minimumAfter:140}),2:Object.freeze({target:251,minimumBefore:155,minimumAfter:230})});
function stagePlan(stage){if(!Object.hasOwn(stages,stage))throw Error('INVALID_EXPANSION_STAGE');return stages[stage];}
const flags={projection_enabled:false,calibrationVerified:false,marketLineVerified:false,independentHoldout:false};
function validateSeason(c,year){
 if(!Array.isArray(c?.rows)||!Array.isArray(c?.games)||!c.games.length||!c.rows.length)throw Error('SEASON_ARCHIVE_REQUIRED');
 const ids=new Map();
 for(const g of c.games){if(typeof g.id!=='string'||!g.date?.startsWith(year+'-')||ids.has(g.id))throw Error('SEASON_GAME_IDENTITY_CONFLICT');ids.set(g.id,g);}
 for(const r of c.rows){const g=ids.get(r.gameId);if(!g||g.date!==r.date||![g.home,g.away].includes(r.team)||r.opponent!==(g.home===r.team?g.away:g.home))throw Error('SEASON_PLAYER_IDENTITY_CONFLICT');}
 return ids;
}
function transfer(prior,current){
 const a=validateSeason(prior,2024),b=validateSeason(current,2025);
 if([...a.keys()].some(k=>b.has(k)))throw Error('CROSS_SEASON_DUPLICATE_GAME');
 const early=buildCases('NCAAF',{rows:prior.rows}),late=buildCases('NCAAF',{rows:current.rows});
 // Each season builds five-prior-case references from that season only.
 const start24=Date.parse('2024-01-01')/86400000,end24=Date.parse('2025-01-01')/86400000,end25=Date.parse('2026-01-01')/86400000;
 if(early.cases.some(x=>x.priorThrough<start24||x.period>=end24||x.priorThrough>=x.period)||late.cases.some(x=>x.priorThrough<end24||x.period>=end25||x.priorThrough>=x.period))throw Error('SEASON_CUTOFF_CONFLICT');
 const cases=[...early.cases.map(x=>({...x,phase:'CALIBRATION'})),...late.cases.map(x=>({...x,phase:'HOLDOUT'}))];
 const results=evaluate(cases),by=new Map(results.map(r=>[r.role+'|'+r.stat,r])),scopes=new Map([...early.scopes,...late.scopes].map(r=>[r.role+'|'+r.stat,r]));
 for(const [k,s] of scopes)if(!by.has(k))by.set(k,{...s,status:'NO_ELIGIBLE_CASES',calibrationCases:0,holdoutCases:0,metrics:null});
 const counts=new Map();for(const r of cases){const k=r.role+'|'+r.stat+'|'+r.phase,c=counts.get(k)??{cases:0,games:new Set(),players:new Set()};c.cases++;c.games.add(r.game);c.players.add(r.playerKey);counts.set(k,c);}
 const summarize=c=>({cases:c?.cases??0,games:c?.games.size??0,players:c?.players.size??0});
 const sufficient=c=>c.cases>=100&&c.games>=30&&c.players>=20;
 const all=[...by.values()].map(r=>{const calibration=summarize(counts.get(r.role+'|'+r.stat+'|CALIBRATION')),evaluation=summarize(counts.get(r.role+'|'+r.stat+'|HOLDOUT'));return {...r,coverage:{calibration,evaluation,calibrationReady:sufficient(calibration),evaluationReady:sufficient(evaluation)}};});
 return {contract:'prop-lock-ncaaf-season-transfer-v1',trainingSeason:2024,evaluationSeason:2025,priorGames:a.size,currentGames:b.size,priorPlayerGames:prior.rows.length,currentPlayerGames:current.rows.length,calibrationCases:early.cases.length,evaluationCases:late.cases.length,measuredScopes:all.filter(r=>r.metrics).length,totalScopes:all.length,results:all,...flags,limitations:['Already inspected 2025 data, not independent future evaluation.','Within-season five-prior-observation histories only. Transfers and long gaps remain reset.','Fit interval and probability bins on 2024 cases only; 2025 evaluates them. All lines synthetic.','A benchmark with measured metrics is not necessarily an improvement or production calibration.']};
}
async function expand({stage=1,dir='.ncaaf-history-2024',collect=false,fetcher=fetch,now=Date.now(),pause=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 const bounds=stagePlan(stage);
 if(path.basename(path.resolve(dir))==='.ncaaf-source-cache')throw Error('CURRENT_SEASON_ARCHIVE_PROTECTED');
 if(!fs.existsSync(dir))throw Error('PRIOR_SEED_REQUIRED');
 const schedule=await readPriorSchedules(dir,{collect:false,fetcher,now,pause});
 const before=loadNormalized({dir,dates:DATES,now});validateSeason(before,2024);
 if(before.games.length<bounds.minimumBefore||before.games.length>bounds.target)throw Error('PRIOR_SEED_SCOPE_INVALID');
 const existing=new Set(before.games.map(g=>g.id)),files=fs.readdirSync(dir).filter(n=>/^game-\d+\.json$/.test(n));
 if(files.length!==existing.size||files.some(n=>!existing.has(n.slice(5,-5))))throw Error('PRIOR_ARCHIVE_SCOPE_CONFLICT');
 // Validate 2025 before spending any 2024 source requests.
 const current=loadNormalized({now});validateSeason(current,2025);
 if(current.games.length<480)throw Error('CURRENT_480_GAME_CACHE_REQUIRED');
 const p=plan(schedule.games,existing,{target:bounds.target,maxNew:collect?MAX_NEW:0});
 const r=collect?await fill(dir,p.additions,{fetcher,now,pause}):{requests:0,completed:0,failed:[]};
 if(r.failed.length)throw Error('PRIOR_EXPANSION_STOPPED:'+r.failed[0].reason);
 const after=loadNormalized({dir,dates:DATES,now});validateSeason(after,2024);
 if(after.games.length!==before.games.length+r.completed||after.games.length>bounds.target||after.games.length<bounds.minimumAfter)throw Error('PRIOR_EXPANSION_COVERAGE_INSUFFICIENT');
 return {stage,retainedBefore:before.games.length,retainedAfter:after.games.length,summaryRequests:r.requests,scheduleRequests:schedule.requests,oddsRequests:0,plan:{before:p.before,after:p.after},...transfer(after,current)};
}
if(require.main===module){const collect=process.argv.includes('--collect'),stageArg=process.argv.find(x=>x.startsWith('--stage=')),stage=stageArg?Number(stageArg.slice(8)):1;if(collect&&process.env.NCAAF_PRIOR_EXPANSION_APPROVED!=='true'){console.error('EXPLICIT_EXPANSION_APPROVAL_REQUIRED');process.exitCode=1;}else expand({stage,collect}).then(a=>console.log('NCAAF_SEASON_TRANSFER',JSON.stringify(a))).catch(e=>{console.error(e.message);process.exitCode=1;});}
module.exports={validateSeason,transfer,expand,TARGET,MAX_NEW,stagePlan};
