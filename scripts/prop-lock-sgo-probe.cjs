'use strict';
// One explicitly requested game fetch; second book is strictly cache-only.
const {createMarketSource}=require('./prop-lock-sgo-source.cjs');
const summary=(book,r)=>({book,status:r.status,reason:r.reason??null,requests:r.requests??0,cacheHit:r.cacheHit===true,paired:r.diagnostics?.paired??0,displayed:r.markets?.length??0,withheld:r.diagnostics?.withheld??0});
const flags={marketLineVerified:false,identityMappingVerified:false,upcomingMatchupVerified:false,projection_enabled:false};
async function probeBothBooks(source=createMarketSource(),sport='NBA',{onSnapshots=null}={}){
 const a=await source.snapshot({sport,bookmaker:'draftkings'});
 const books=[summary('draftkings',a)];
 const result={sport,books,totalRequests:a.requests??0,eventsReturned:a.diagnostics?.events??null,quotaAtFetch:a.quotaAtFetch??null,secondBookCacheOnly:true,...flags};
 if(a.status==='UNAVAILABLE')return {...result,status:'UNAVAILABLE',reason:a.reason};
 const b=source.cachedSnapshot({sport,bookmaker:'fanduel'});
 books.push(summary('fanduel',b));result.totalRequests+=b.requests??0;
 if(b.requests!==0||b.cacheHit!==true||result.totalRequests!==2||a.cacheHit!==false||a.diagnostics?.events!==1||b.diagnostics?.events!==1||a.capturedAt!==b.capturedAt)return {...result,status:'INCONCLUSIVE',reason:'SHARED_EVENT_CACHE_NOT_CONFIRMED'};
 if(!a.markets?.length||!b.markets?.length)return {...result,status:'INCONCLUSIVE',reason:'TWO_BOOK_DATA_NOT_AVAILABLE'};
 const all=[...a.markets,...b.markets];
 if(new Set(all.map(m=>m.eventId)).size!==1||a.markets.some(m=>m.bookmaker!=='draftkings')||b.markets.some(m=>m.bookmaker!=='fanduel'))return {...result,status:'INCONCLUSIVE',reason:'BOOK_OR_EVENT_CONFLICT'};
 // Compare bounded displayed rows only, without printing provider/player IDs or quotes.
 const key=m=>JSON.stringify([m.providerPlayerId,m.providerTeamId,m.providerOpponentId,m.stat,m.role]);
 const byBook=rows=>{const map=new Map();for(const m of rows){const lines=map.get(key(m))??new Set();lines.add(m.line);map.set(key(m),lines);}return map;};
 const left=byBook(a.markets),right=byBook(b.markets);let overlap=0,sharedLine=0;
 for(const [k,lines] of left){if(!right.has(k))continue;overlap++;if([...lines].some(line=>right.get(k).has(line)))sharedLine++;}
 const context=onSnapshots?await onSnapshots(a,b):null;
 return {...result,status:'SHARED_EVENT_TWO_BOOKS_RECEIVED_UNVERIFIED',displayedSample:{matchedPlayerStatGroups:overlap,groupsWithSharedLine:sharedLine,groupsWithoutSharedLine:overlap-sharedLine},...(context?{context}:{} )};
}
if(require.main===module)probeBothBooks().then(r=>{console.log(JSON.stringify(r));if(r.status!=='SHARED_EVENT_TWO_BOOKS_RECEIVED_UNVERIFIED')process.exitCode=1;}).catch(()=>{console.log(JSON.stringify({status:'UNAVAILABLE',reason:'PROBE_FAILED'}));process.exitCode=1;});
module.exports={probeBothBooks};
