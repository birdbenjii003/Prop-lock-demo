'use strict';
// Supplemental personal history, conditional on actual observed relief appearances.
// Never changes the latest-team stint, Scenario workload, or predictive calibration.
const {valid:validPrior}=require('./nhl-trait-peer-archive.cjs');
const stats=['saves','shotsAgainst','goalsAgainst'];
const key=r=>r.playerKey+':'+r.gameId;
const order=(a,b)=>a.date.localeCompare(b.date)||Number(a.gameId)-Number(b.gameId);
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function observed(rows,stat,line){
 const a=[...rows].sort(order),n=a.length,seconds=a.reduce((s,r)=>s+r.seconds,0),total=a.reduce((s,r)=>s+r.stats[stat],0);
 return {status:n>=5?'OBSERVED_RELIEF_SAMPLE':'INSUFFICIENT_RELIEF_SAMPLE',games:n,teams:[...new Set(a.map(r=>r.team))].sort(),firstDate:a[0]?.date??null,lastDate:a.at(-1)?.date??null,average:n>=5?total/n:null,above:n>=5?a.filter(r=>r.stats[stat]>line).length:null,below:n>=5?a.filter(r=>r.stats[stat]<line).length:null,equal:n>=5?a.filter(r=>r.stats[stat]===line).length:null,minutes:n>=5?{average:seconds/60/n,low:Math.min(...a.map(r=>r.seconds))/60,high:Math.max(...a.map(r=>r.seconds))/60}:null,per60:n>=5?total*3600/seconds:null};
}
function reliefObservedHistory(current,archive,{playerKey,stat,line,asOf,opponent=null,latestTeam=null}={}){
 const base={scope:'OBSERVED_RELIEF_APPEARANCES_OLDER_AND_RETAINED_SEPARATE',projectionEnabled:false,calibrationVerified:false,upcomingRoleConfirmed:false,upcomingTeamConfirmed:false,entryProbability:null,currentWorkloadEstimate:null};
 const empty=reason=>({...base,status:'UNAVAILABLE',reason,combined:null});
 if(!Array.isArray(current)||!/^nhl:[1-9]\d*$/.test(playerKey??'')||!stats.includes(stat)||!Number.isFinite(line)||line<0||!day(asOf))return empty('INVALID_QUERY');
 if(archive?.status!=='VERIFIED_PEER_ARCHIVE'||!Array.isArray(archive.rows))return empty(archive?.reason??'NHL_PRIOR_PEER_ARCHIVE_UNAVAILABLE');
 const allCurrent=current.filter(r=>r.playerKey===playerKey&&r.role==='GOALIE'&&r.date<asOf);
 const allPrior=archive.rows.filter(r=>r.playerKey===playerKey&&r.role==='GOALIE'&&r.date<asOf);
 if(!allPrior.every(validPrior))return empty('INVALID_PRIOR_GOALIE_ROW');
 const all=[...allCurrent,...allPrior];
 if(new Set(all.map(key)).size!==all.length)return empty('RELIEF_HISTORY_IDENTITY_CONFLICT');
 if(allCurrent.some(r=>!day(r.date)||!Number.isInteger(r.seconds)||r.seconds<=0||r.seconds>3900||!stats.every(k=>Number.isSafeInteger(r.stats?.[k])&&r.stats[k]>=0)||r.stats.saves+r.stats.goalsAgainst!==r.stats.shotsAgainst))return empty('INVALID_RETAINED_GOALIE_ROW');
 const older=allPrior.filter(r=>r.goalieRole==='RELIEVER'),retained=allCurrent.filter(r=>r.goalieRole==='RELIEVER'),combined=[...older,...retained];
 const summary=observed(combined,stat,line);
 return {...base,status:summary.status,source:archive.source,priorSeason:archive.season,stat,line,asOf,retained:observed(retained,stat,line),priorSeasonHistory:observed(older,stat,line),combined:summary,latestObservedTeamHistory:latestTeam?observed(combined.filter(r=>r.team===latestTeam),stat,line):null,opponentHistory:opponent?observed(combined.filter(r=>r.opp===opponent),stat,line):null,latestObservedTeam:latestTeam,referenceEligible:summary.games>=5&&retained.length>0&&older.length>0,limitations:['This is historical relief experience across observed team/season boundaries, not current-role continuity.','Only actual relief appearances; excludes starters and nonappearances.','Observed minutes and line counts are descriptive; no entry likelihood or upcoming ice time.','The earlier archive is a separate source scope and does not change native current-team scenario or trait calculations.']};
}
module.exports={reliefObservedHistory};
