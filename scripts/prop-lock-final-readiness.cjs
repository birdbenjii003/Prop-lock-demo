'use strict';
// Private offline pre-calibration admission. This never enables predictions.
const SPORTS=['NFL','NBA','MLB','NHL','NCAAB','NCAAF'];
const SOURCES={
 NFL:'NFLVERSE_CURRENT_PRIVATE_RETAINED',NBA:'SPORTSDATAVERSE_ESPN_NBA_PRIVATE',
 MLB:'RETROSHEET_2026_CHADWICK_REGISTER',NHL:'APPROVED_PRIVATE_REFRESH_CANDIDATE',
 NCAAB:'APPROVED_PRIVATE_REFRESH_CANDIDATE',NCAAF:'RETAINED_NCAAF_THREE_SEASON_PRIVATE_RESEARCH_ARCHIVE'
};
const flags={paidRequests:0,networkRequests:0,predictionsEnabled:false,calibrationPerformed:false};
function required(sport,env){
 const names={NFL:'NFL_PRIVATE_RETAINED_FILE',NBA:'NBA_PRIVATE_RETAINED_FILE',NHL:'PROP_LOCK_APPROVED_CANDIDATE_DIR',NCAAB:'PROP_LOCK_APPROVED_CANDIDATE_DIR',NCAAF:'NCAAF_PRIVATE_CURRENT_FILE'};
 return names[sport]&&!env[names[sport]]?'MISSING_'+names[sport]:null;
}
async function check({env=process.env,loader,audit,categories}={}){
 if(!loader||!audit||!categories){const m=require('./multisport-retained-audit.cjs');loader??=m.load;audit??=m.audit;categories??=m.categories;}
 const originalFetch=globalThis.fetch;
 globalThis.fetch=()=>{throw Error('OFFLINE_FETCH_PROHIBITED');};
 const sports=[];
 try{
  for(const sport of SPORTS){
   let failure=required(sport,env);
   try{
    if(failure){sports.push({sport,status:'BLOCKED',reason:failure});continue;}
    const snapshot=await loader(sport,{approvedNBA:true});
    if(snapshot?.reason||snapshot?.source!==SOURCES[sport]){
     sports.push({sport,status:'BLOCKED',reason:snapshot?.reason??'APPROVED_CURRENT_SOURCE_REQUIRED'});
     continue;
    }
    if(['NHL','NCAAB'].includes(sport)&&snapshot.sourceCounts?.sourceTier!=='EXACT_DIGEST_APPROVED_RUNTIME'){
     sports.push({sport,status:'BLOCKED',reason:'EXACT_DIGEST_APPROVAL_REQUIRED'});continue;
    }
    const expected=sport==='NFL'?[...new Set(snapshot.data.profiles.map(p=>'|'+p.stat))]:categories(sport).map(({role,stat})=>(role??'')+'|'+stat);
    const report=await audit(sport,snapshot);
    const actual=new Set(report.statCategories??[]);
    if(report.status!=='RETAINED_BOUNDED_INTEGRATION_PASS'||!expected.length||actual.size!==expected.length||expected.some(k=>!actual.has(k))||report.individualReports!==expected.length*3||report.historicalReady<expected.length||report.requests!==0||report.predictionsEnabled!==false||report.calibrationPerformed!==false){
     sports.push({sport,status:'BLOCKED',reason:'FULL_CATEGORY_METHOD_PARITY_REQUIRED',expectedCategories:expected.length,passedCategories:actual.size,failedCases:report.failures?.length??null});continue;
    }
    sports.push({sport,status:'HISTORICAL_RESEARCH_READY',categories:expected.length,individualReports:report.individualReports,combinedReports:report.combinedReports});
   }catch(e){sports.push({sport,status:'BLOCKED',reason:'PRIVATE_ARCHIVE_OR_AUDIT_FAILED'});}
  }
 }finally{globalThis.fetch=originalFetch;}
 const ready=sports.every(s=>s.status==='HISTORICAL_RESEARCH_READY');
 return {status:ready?'HISTORICAL_PRECALIBRATION_READY':'HISTORICAL_PRECALIBRATION_BLOCKED',sports,historyReady:ready,liveIdentityVerified:false,marketSettlementVerified:false,calibrationReady:false,...flags};
}
if(require.main===module)check().then(r=>{console.log('FINAL_PRECALIBRATION_READINESS',JSON.stringify(r));if(!r.historyReady)process.exitCode=1;}).catch(()=>{console.error('FINAL_PRECALIBRATION_READINESS_FAILED');process.exitCode=1;});
module.exports={check,SPORTS,SOURCES};
