'use strict';
// Consumes the existing opt-in collector's JSONL records without fetching
// any quotes or asserting that caller-provided provider-ID maps are authentic.
const {timestamp}=require('./prop-lock-nfl-week-bridge.cjs');
const {MAX_CANDIDATES}=require('./prop-lock-brain-scan.cjs');
const stats={passing_yards:'Passing Yards',rushing_yards:'Rushing Yards',receiving_yards:'Receiving Yards'};
const books=new Set(['draftkings','fanduel']);
const word=x=>typeof x==='string'&&x.length>0&&x.length<=150&&x.trim()===x;
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const keys=(x,allowed)=>obj(x)&&Object.keys(x).every(k=>allowed.includes(k));
function utc(v){
 // The existing archive uses +00:00 and microseconds. Preserve the source
 // precision for validation, then truncate to the canonical millisecond format.
 if(typeof v!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)$/.test(v))return null;
 const m=v.match(/^(.*?)(?:\.(\d{1,6}))?(?:Z|\+00:00)$/);
 return timestamp(m[1]+'.'+(m[2]??'').padEnd(3,'0').slice(0,3)+'Z');
}
const iso=t=>new Date(t).toISOString();
function bridgeArchivedQuotes(input,evidence){
 const base={contract:'prop-lock-nfl-market-bridge-v1',marketLineVerified:false,identityMappingVerified:false,projection_enabled:false,markets:[],rows:[]};
 const fail=reason=>({...base,status:'WITHHELD',reason});
 if(!keys(input,['snapshotAt','quotes','eventMappings','playerMappings'])||!Array.isArray(input.quotes)||!input.quotes.length||input.quotes.length>500||!Array.isArray(input.eventMappings)||input.eventMappings.length>32||!Array.isArray(input.playerMappings)||input.playerMappings.length>500)return fail('INVALID_ARCHIVE_BATCH');
 const now=timestamp(input.snapshotAt);
 if(now===null||!evidence||evidence.reason)return fail('NFL_RETAINED_EVIDENCE_UNAVAILABLE');
 const events=new Map(),players=new Map(),mappedEvents=new Set(),mappedPlayers=new Set();
 for(const e of input.eventMappings){
  if(!keys(e,['providerEventId','eventId','home','away'])||!word(e.providerEventId)||!/^\d+$/.test(e.eventId??'')||!word(e.home)||!word(e.away)||events.has(e.providerEventId)||mappedEvents.has(e.eventId))return fail('AMBIGUOUS_EVENT_MAPPING');
  const g=evidence.mapped.find(x=>x.id===e.eventId);
  if(!g||g.teams.find(t=>t.homeAway==='home')?.abbreviation!==e.home||g.teams.find(t=>t.homeAway==='away')?.abbreviation!==e.away)return fail('EVENT_MAPPING_SCHEDULE_CONFLICT');
  events.set(e.providerEventId,g);mappedEvents.add(e.eventId);
 }
 for(const p of input.playerMappings){
  if(!keys(p,['providerPlayerId','playerKey','team'])||!word(p.providerPlayerId)||!/^id:00-\d{7}$/.test(p.playerKey??'')||!word(p.team)||players.has(p.providerPlayerId)||mappedPlayers.has(p.playerKey))return fail('AMBIGUOUS_PLAYER_MAPPING');
  players.set(p.providerPlayerId,p);mappedPlayers.add(p.playerKey);
 }
 const groups=new Map(),rows=[];
 for(const [i,q] of input.quotes.entries()){
  const reject=reason=>rows.push({quoteIndex:i,status:'WITHHELD',reason});
  if(!obj(q)||q.provider!=='SportsGameOdds'||q.pregame!==true||!word(q.event_id)||!word(q.player_id)||!Object.hasOwn(stats,q.stat)||!books.has(q.bookmaker)||!['over','under'].includes(q.side)||!Number.isFinite(q.line)||q.line<0||q.line>1000||!word(q.price)||!/^[-+]?\d{3,5}$/.test(q.price)){reject('INVALID_ARCHIVED_QUOTE');continue;}
  const e=events.get(q.event_id),p=players.get(q.player_id);
  if(!e||!p){reject('EXPLICIT_ID_MAPPING_REQUIRED');continue;}
  const start=utc(q.game_start_utc),captured=utc(q.captured_at_utc),updated=utc(q.provider_updated_at_utc);
  if(start===null||captured===null||updated===null||captured>now||updated>captured||now-captured>900000||now-updated>900000||captured>=start||start<=now){reject('QUOTE_STALE_OR_TIME_UNVERIFIED');continue;}
  if(timestamp(e.kickoff)!==start||e.state!=='pre'||e.completed===true||!e.teams.some(t=>t.abbreviation===p.team)){reject('QUOTE_SCHEDULE_OR_TEAM_CONFLICT');continue;}
  // Pair sides from the same capture, bookmaker, event, player, stat and line.
  // Never combine lines from different books, captures or thresholds.
  const k=JSON.stringify([q.event_id,q.player_id,q.stat,q.bookmaker,q.captured_at_utc,q.line]);
  if(!groups.has(k))groups.set(k,[]);
  groups.get(k).push({i,q,e,p,captured,updated});
 }
 const markets=[],paired=[];
 for(const group of groups.values()){
  if(group.length!==2||new Set(group.map(x=>x.q.side)).size!==2){
   for(const x of group)rows.push({quoteIndex:x.i,status:'WITHHELD',reason:'EXACT_PAIRED_SIDES_REQUIRED'});
   continue;
  }
  const {q,e,p,captured}=group[0],id='archive-'+group[0].i;
  markets.push({id,eventId:e.id,playerKey:p.playerKey,stat:stats[q.stat],line:q.line,team:p.team,observedAt:iso(captured),source:'SportsGameOdds retained quote / '+q.bookmaker});
  paired.push({id,bookmaker:q.bookmaker,quoteIndexes:group.map(x=>x.i),providerUpdatedAt:group.map(x=>iso(x.updated))});
  for(const x of group)rows.push({quoteIndex:x.i,status:'PAIRED_UNVERIFIED',marketId:id});
 }
 if(markets.length>MAX_CANDIDATES)return fail('PAIRED_MARKET_BATCH_LIMIT');
 return {...base,status:markets.length?'ARCHIVE_PAIRED_UNVERIFIED':'NO_ELIGIBLE_ARCHIVE_MARKETS',markets,paired,rows:rows.sort((a,b)=>a.quoteIndex-b.quoteIndex)};
}
module.exports={bridgeArchivedQuotes};
