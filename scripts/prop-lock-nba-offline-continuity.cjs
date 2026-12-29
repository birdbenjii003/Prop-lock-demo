'use strict';
// Offline continuity comparator; the approved archive must be recovered byte-for-byte.
// Never fetches data, changes pins, promotes a candidate, or emits player records.
const fs=require('node:fs'),crypto=require('node:crypto');
const SOURCE='SPORTSDATAVERSE_ESPN_NBA_PRIVATE',MAX=50_000_000;
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const id=x=>typeof x==='string'&&/^[1-9]\d{0,15}$/.test(x);
const flags={paidRequests:0,networkRequests:0,promotionAllowed:false,calibrationVerified:false,projection_enabled:false};
const block=(reason,extra={})=>({status:'CONTINUITY_BLOCKED',reason,...flags,...extra});
function canonical(v){if(v===null||typeof v!=='object')return JSON.stringify(v);if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';}
function load(bytes,proof){
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>=MAX||proof?.source!==SOURCE||!/^\w{64}$/.test(proof.normalizedSha256??'')||hash(bytes)!==proof.normalizedSha256)throw Error('ARCHIVE_DIGEST_MISMATCH');
 const a=JSON.parse(bytes);if(a.schemaVersion!==1||a.source!==SOURCE||!Array.isArray(a.rows)||!Array.isArray(proof.coverage)||proof.coverage.reduce((n,c)=>n+c.rows,0)!==a.rows.length||!a.rows.length)throw Error('ARCHIVE_SCOPE_INVALID');
 const rows=new Map(),games=new Map();let last='';
 for(const r of a.rows){const game=String(r.gameId??''),player=String(r.playerId??'');if(!id(game)||!id(player)||!day(r.date))throw Error('ROW_IDENTITY_INVALID');const k=game+'|'+player;if(rows.has(k)||games.has(game)&&games.get(game)!==r.date)throw Error('DUPLICATE_OR_CONFLICTING_ROW');rows.set(k,hash(canonical(r)));games.set(game,r.date);if(r.date>last)last=r.date;}
 return {rows,games,last};
}
function compare({priorBytes,priorProof,candidateBytes,candidateProof}){
 if(!priorBytes)return block('PREVIOUS_APPROVED_ARCHIVE_REQUIRED');
 let old,next;try{old=load(priorBytes,priorProof);}catch(e){return block('PRIOR_'+e.message);}try{next=load(candidateBytes,candidateProof);}catch(e){return block('CANDIDATE_'+e.message);}
 let missing=0,changed=0,newRows=0,newRowsInOldGames=0,nonChronological=0;
 for(const [k,d] of old.rows){if(!next.rows.has(k))missing++;else if(next.rows.get(k)!==d)changed++;}
 for(const k of next.rows.keys())if(!old.rows.has(k)){newRows++;const g=k.split('|')[0];if(old.games.has(g))newRowsInOldGames++;else if(next.games.get(g)<=old.last)nonChronological++;}
 const metrics={priorRows:old.rows.size,candidateRows:next.rows.size,priorGames:old.games.size,candidateGames:next.games.size,missing,changed,newRows,newRowsInOldGames,nonChronological,priorLastDate:old.last,candidateLastDate:next.last};
 if(missing||changed||newRowsInOldGames||nonChronological)return block('HISTORICAL_ROWS_CHANGED_OR_BACKFILLED',metrics);
 return {status:'CONTINUITY_MATCHED_REVIEW_REQUIRED',...metrics,...flags};
}
function readBytes(p){const st=fs.statSync(p);if(!st.isFile()||st.size>=MAX)throw Error('ARCHIVE_SIZE_INVALID');return fs.readFileSync(p);}
function main(){const [old,candidate,proof]=process.argv.slice(2);const pin=require('../data/nba/current-private-20261228-pin.json');let r;if(!old||!fs.existsSync(old))r=block('PREVIOUS_APPROVED_ARCHIVE_REQUIRED');else try{r=compare({priorBytes:readBytes(old),priorProof:pin,candidateBytes:readBytes(candidate),candidateProof:JSON.parse(fs.readFileSync(proof,'utf8'))});}catch{r=block('PRIVATE_ARCHIVE_OR_PROOF_UNAVAILABLE');}console.log('NBA_OFFLINE_CONTINUITY',JSON.stringify(r));if(r.status==='CONTINUITY_BLOCKED')process.exitCode=1;}
if(require.main===module)main();
module.exports={compare};
