'use strict';
// Provider-neutral, user-supplied market snapshot. No network or live verification.
const {SPORTS}=require('./research-evidence-gateway.cjs');
const {timestamp}=require('./prop-lock-nfl-week-bridge.cjs');
const HEAD=['sport','player','stat','line','role','opponent'];
const MAX_ROWS=20,MAX_CSV=10000;
const disabled={liveFeedConnected:false,marketLineVerified:false,calibrationVerified:false,projection_enabled:false,upcomingMatchupVerified:false,combinedScore:null,overProbability:null,underProbability:null};
const fail=reason=>({status:'UNAVAILABLE',reason,rows:[],researches:[],...disabled});
const word=(x,n=100)=>typeof x==='string'&&x.length>0&&x.length<=n&&x.trim()===x&&!/[\x00-\x1f\x7f]/.test(x);
// Strict CSV; accepts CRLF, trailing newline, quoted commas and escaped quotes.
function parseCsv(input){
 const rows=[];let row=[],field='',mode='start';
 function push(){row.push(field.trim());field='';mode='start';}
 function finish(){push();if(row.some(Boolean))rows.push(row);row=[];if(rows.length>MAX_ROWS+1)throw Error('IMPORT_ROW_LIMIT');}
 for(let i=0;i<input.length;i++){
  const c=input[i];
  if(mode==='quoted'){if(c==='"'){if(input[i+1]==='"'){field+='"';i++;}else mode='closed';}else{if(c==='\r'||c==='\n')throw Error('INVALID_CSV');field+=c;}continue;}
  if(c===','){push();continue;}if(c==='\n'||c==='\r'){if(c==='\r'&&input[i+1]==='\n')i++;finish();continue;}
  if(mode==='closed')throw Error('INVALID_CSV');
  if(c==='"'){if(mode!=='start')throw Error('INVALID_CSV');mode='quoted';continue;}
  field+=c;mode='plain';
 }
 if(mode==='quoted')throw Error('INVALID_CSV');if(row.length||field||mode==='closed')finish();return rows;
}
function importMarkets(session,input,{now=Date.now()}={}){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['csv','source','observedAt'].includes(k))||typeof input.csv!=='string'||input.csv.length>MAX_CSV||!word(input.source))return fail('INVALID_MARKET_IMPORT');
 let capture={source:input.source,observedAt:null,timing:'OBSERVATION_TIME_NOT_SUPPLIED',verified:false};
 if(input.observedAt!==undefined&&input.observedAt!==''){
  const t=timestamp(input.observedAt);if(t===null||t>now)return fail('INVALID_OR_FUTURE_OBSERVATION_TIME');
  capture={...capture,observedAt:input.observedAt,timing:now-t>900000?'STALE_SUPPLIED_SNAPSHOT':'RECENT_SUPPLIED_TIMESTAMP_UNVERIFIED'};
 }
 let csv;try{csv=parseCsv(input.csv.replace(/^\uFEFF/,''));}catch(e){return fail(e.message);}
 if(csv.length<2||JSON.stringify(csv[0].map(x=>x.toLowerCase()))!==JSON.stringify(HEAD))return fail('INVALID_MARKET_HEADER');
 const rows=[],candidates=[],cache=new Map();
 for(let i=1;i<csv.length;i++){
  const raw=csv[i],id='import-'+i;
  const [sport0,player,stat,lineText,role0,opponent]=raw,sport=sport0?.toUpperCase(),role=role0?.toUpperCase()||null;
  const base={id,rowNumber:i+1,sport:SPORTS.includes(sport)?sport:null,player:word(player)?player:null,stat:word(stat)?stat:null,line:null,role,opponent:word(opponent)?opponent:null,researchIndex:null};
  const reject=reason=>rows.push({...base,status:'WITHHELD',reason});
  if(raw.length!==HEAD.length||!SPORTS.includes(sport)||!word(player)||!word(stat)||!/^[-+]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(lineText??'')||(opponent!==''&&!word(opponent,40))) {reject('INVALID_MARKET_ROW');continue;}
  const line=Number(lineText);if(!Number.isFinite(line)||(sport!=='NCAAF'&&line<0)){reject('INVALID_LINE');continue;}base.line=line;
  if(sport==='MLB'?!['BATTER','PITCHER'].includes(role):sport==='NHL'?!['SKATER','GOALIE'].includes(role):role!==null){reject('ROLE_REQUIRED_OR_NOT_APPLICABLE');continue;}
  const key=JSON.stringify([sport,player.toLowerCase()]);
  let q=cache.get(key);if(!q){q=session.search({sport,query:player,limit:100});cache.set(key,q);}
  if(q.status==='UNAVAILABLE'){reject('HISTORICAL_SOURCE_UNAVAILABLE');continue;}
  const exactKeys=q.players.filter(p=>p.sport===sport&&p.playerKey===player),exactNames=q.players.filter(p=>p.sport===sport&&p.name?.toLowerCase()===player.toLowerCase());
  if(exactKeys.length!==1&&q.totalMatches!==q.players.length){reject('INCOMPLETE_PLAYER_SEARCH');continue;}
  const exact=exactKeys.length?exactKeys:exactNames;if(exact.length!==1){reject(exact.length?'AMBIGUOUS_PLAYER_IDENTITY':'EXACT_PLAYER_NOT_FOUND');continue;}
  const p=exact[0],options=p.statOptions.filter(o=>o.role===role&&o.stat.toLowerCase()===stat.toLowerCase());
  if(options.length!==1){reject('UNSUPPORTED_OR_AMBIGUOUS_STAT');continue;}
  const candidate={id,sport,playerKey:p.playerKey,stat:options[0].stat,line,...(role?{role}:{}),...(opponent?{opponent}:{})};
  candidates.push(candidate);rows.push({...base,player:p.name??p.playerKey,playerKey:p.playerKey,stat:candidate.stat,status:'IDENTITY_RESOLVED_HISTORICALLY',reason:null});
 }
 const scan=candidates.length?session.scan({candidates}):null;
 for(const row of rows){if(row.status==='WITHHELD')continue;const r=scan?.rows?.find(x=>x.id===row.id);row.researchIndex=r?.researchIndex??null;row.status=r?.status??'UNAVAILABLE';row.reason=r?.reason??scan?.reason??null;}
 const reviewed=rows.filter(r=>!['WITHHELD','UNAVAILABLE'].includes(r.status)).length;
 return {status:reviewed?'IMPORTED_HISTORICAL_RESEARCH':'NO_RESEARCH_AVAILABLE',capture,rows,researches:scan?.researches??[],counts:{submitted:rows.length,identityResolved:candidates.length,researchCompleted:reviewed,withheld:rows.filter(r=>r.status==='WITHHELD').length,unavailable:rows.filter(r=>r.status==='UNAVAILABLE').length,uniqueResearchExecutions:scan?.counts?.uniqueResearchExecutions??0},lineSource:'USER_SUPPLIED_MARKET_UNVERIFIED',...disabled};
}
module.exports={importMarkets,parseCsv};
