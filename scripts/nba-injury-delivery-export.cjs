'use strict';
const fs=require('node:fs');
function prepare(input,audit,{now=Date.now()}={}){
 const c=input?.candidate,a=c?.audit,at=Date.parse(input?.fetchedAt);
 if(!Number.isFinite(now)||typeof input?.fetchedAt!=='string'||!input.fetchedAt.endsWith('Z')||!Number.isFinite(at)||at>now||now-at>=3600000||a?.status!=='FORMAT_PROBE_ONLY'||!/^[a-f0-9]{64}$/.test(a.sha256||'')||!/^Injury-Report_\d{4}-\d{2}-\d{2}_\d{2}_\d{2}[AP]M\.pdf$/.test(a.filename||'')||!Array.isArray(c.groups))throw Error('Candidate invalid or stale');
 if(audit?.schema!==1||audit.publicationEnabled!==false||!Array.isArray(audit.snapshots)||!audit.snapshots.some(s=>s?.status==='CANDIDATE_MATCHED'&&s.publicationEnabled===false&&s.provenance?.sha256===a.sha256&&s.snapshot?.fetchedAt===input.fetchedAt))throw Error('No matching successful audit');
 // Allowlist fields. Raw PDF text, free-form comments and local data are excluded.
 const groups=c.groups.map(g=>({gameDate:g.gameDate,clockET:g.clockET,home:g.home,away:g.away,team:g.team,reportSubmitted:g.reportSubmitted,entries:g.entries.map(e=>({name:e.name,status:e.status}))}));
 const result={schema:1,kind:'NBA_INJURY_CANDIDATE',publicationEnabled:false,fetchedAt:input.fetchedAt,candidate:{status:c.status,method:c.method,audit:{status:a.status,filename:a.filename,sha256:a.sha256,pages:a.pages,matchup_markers:a.matchup_markers,status_word_markers:a.status_word_markers,unsubmitted_markers:a.unsubmitted_markers},groups}};
 if(Buffer.byteLength(JSON.stringify(result))>1000000)throw Error('Payload exceeds limit');
 return result;
}
if(require.main===module){const [input,audit,out]=process.argv.slice(2);const read=p=>{if(fs.statSync(p).size>2000000)throw Error('Oversized input');return JSON.parse(fs.readFileSync(p,'utf8'));};fs.writeFileSync(out,JSON.stringify(prepare(read(input),read(audit))));}
module.exports={prepare};
