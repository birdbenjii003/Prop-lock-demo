'use strict';
// Historical-only operating entry point. Reuses retained sources; never collects.
const {SPORTS}=require('./research-evidence-gateway.cjs');
const {createWorkspace}=require('./multisport-research-workspace.cjs');
const {createBrain}=require('./prop-lock-brain.cjs');
const disabled={liveFeedConnected:false,marketLineVerified:false,calibrationVerified:false,projection_enabled:false,currentRosterVerified:false};
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const invalid=reason=>({status:'UNAVAILABLE',reason,...disabled});
async function openRetainedBrain(input={},options={}){
 const sports=input.sports??SPORTS,asOf=input.asOf??new Date().toISOString().slice(0,10);
 if(!Array.isArray(sports)||!sports.length||sports.length>SPORTS.length||new Set(sports).size!==sports.length||sports.some(s=>!SPORTS.includes(s))||!date(asOf)||asOf>new Date().toISOString().slice(0,10))return invalid('INVALID_RETAINED_SESSION');
 const load=options.loader??require('./multisport-retained-audit.cjs').load;
 const data={},coverage=[];let nflThrough=null;
 for(const sport of sports){
  try{
   const loaded=await load(sport);
   if(loaded?.reason){coverage.push({sport,status:'SOURCE_UNAVAILABLE',reason:loaded.reason});continue;}
   if(sport==='NFL'){
    // Weekly-only archived data cannot establish a date-aligned historical replay.
    // Require a current-day archive session or an explicit completed week cutoff.
    const cut=input.nflThrough??loaded.cut?.nflThrough,latest=loaded.cut?.nflThrough;
    if((input.asOf!==undefined&&input.nflThrough===undefined)||!cut||!latest||!Number.isInteger(cut.season)||cut.season<1990||!Number.isInteger(cut.week)||cut.week<1||cut.week>23||cut.season>latest.season||cut.season===latest.season&&cut.week>latest.week||!Array.isArray(loaded.data?.profiles)){coverage.push({sport,status:'SOURCE_UNAVAILABLE',reason:'NFL_ARCHIVE_CUTOFF_REQUIRED_OR_OUT_OF_RANGE'});continue;}
    nflThrough={season:cut.season,week:cut.week};data[sport]=loaded.data;
    coverage.push({sport,status:'ARCHIVE_LOADED_UNVERIFIED',source:loaded.source,nflThrough,latestRetainedWeek:latest,...loaded.sourceCounts});
    continue;
   }
   const candidates=(Array.isArray(loaded)?loaded:[loaded]).filter(s=>Array.isArray(s?.data?.rows)&&s.data.rows.length>0).map(s=>({s,latest:s.data.rows.reduce((max,r)=>date(r.date)&&r.date<asOf&&r.date>max?r.date:max,'') })).filter(x=>x.latest).sort((a,b)=>b.latest.localeCompare(a.latest));
   if(!candidates.length){coverage.push({sport,status:'SOURCE_UNAVAILABLE',reason:'NO_RETAINED_PRE_CUTOFF_ROWS'});continue;}
   if(candidates.length>1&&candidates[0].latest===candidates[1].latest){coverage.push({sport,status:'SOURCE_UNAVAILABLE',reason:'AMBIGUOUS_RETAINED_SCOPE'});continue;}
   const {s,latest}=candidates[0];
   // Do not combine separate source scopes or fabricate continuity across seasons.
   data[sport]=s.data;
   coverage.push({sport,status:'ARCHIVE_LOADED_UNVERIFIED',source:s.source,latestRetainedPreCutoffDate:latest,daysFromCutoff:Math.round((Date.parse(asOf)-Date.parse(latest))/86400000),sourceRows:s.data.rows.length,otherScopesWithheld:candidates.length-1,...s.sourceCounts});
  }catch{coverage.push({sport,status:'SOURCE_UNAVAILABLE',reason:'RETAINED_SOURCE_READ_OR_REPLAY_FAILED'});}
 }
 const cut={asOf,nflThrough},brain=createBrain(data),workspace=createWorkspace(data);
 const valid=x=>x&&typeof x==='object'&&!Array.isArray(x)&&!Object.hasOwn(x,'asOf')&&!Object.hasOwn(x,'nflThrough');
 return {status:Object.keys(data).length?'HISTORICAL_SESSION_OPEN':'NO_RETAINED_SOURCES',asOf,nflThrough,coverage,...disabled,
  search:x=>valid(x)?brain.search({...x,...cut}):invalid('SESSION_CUTOFF_IMMUTABLE'),
  research:x=>valid(x)?brain.research({...x,...cut}):invalid('SESSION_CUTOFF_IMMUTABLE'),
  method:x=>valid(x)&&['deepDive','scenarios','traitMatch'].includes(x.method)?workspace.run({...x,...cut}):invalid('INVALID_INDIVIDUAL_METHOD_OR_CUTOFF'),
  scan:x=>valid(x)?brain.scan({...x,...cut}):invalid('SESSION_CUTOFF_IMMUTABLE')
 };
}
module.exports={openRetainedBrain};
