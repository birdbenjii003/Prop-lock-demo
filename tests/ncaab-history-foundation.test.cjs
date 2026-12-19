'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {schedule,normalize,profiles}=require('../scripts/ncaab-history-foundation.cjs');
const date='2025-11-10',start='2025-11-10T23:00:00Z',now=Date.parse('2025-11-12T00:00:00Z');
const status={type:{name:'STATUS_FINAL',completed:true},period:2};
const competitors=[{homeAway:'home',team:{id:'2001'},linescores:[{displayValue:'30'},{displayValue:'35'}]},{homeAway:'away',team:{id:'2002'},linescores:[{displayValue:'25'},{displayValue:'30'}]}];
const event={id:'401',date:start,status,competitions:[{id:'401',date:start,status,competitors}]};
const keys=['minutes','fieldGoalsMade-fieldGoalsAttempted','threePointFieldGoalsMade-threePointFieldGoalsAttempted','freeThrowsMade-freeThrowsAttempted','points','rebounds','assists','steals','blocks','turnovers'];
const make=()=>({header:{id:'401',competitions:structuredClone(event.competitions)},boxscore:{players:['2001','2002'].map((team,j)=>({team:{id:team},statistics:[{keys,athletes:Array.from({length:6},(_,i)=>({athlete:{id:String(j*10+i+1),displayName:'Fixture '+i},didNotPlay:i===5,stats:['32','4-9','2-4','1-2','11','4','3','1','0','2']}))}]}))}});
const g=schedule({events:[event]},{date,now}).games[0];
test('stable college IDs, completed schedule and duplicates',()=>{assert.equal(g.home,'2001');assert.equal(schedule({events:[event,event]},{date,now}).reason,'EVENT_IDENTITY_CONFLICT');assert.equal(schedule({events:[event]},{date:'2025-11-11',now}).games.length,0);});
test('NCAA 40-minute limit, no DNP zero rows, shared 11 stat types',()=>{const x=normalize(make(),g,{now});assert.equal(x.status,'NORMALIZED_BOX_SCORE');assert.equal(x.rows.length,10);assert.equal(x.maxMinutes,40);assert.equal(x.coverage['2001'].dnp,1);const p=profiles(x.rows);assert.equal(p.profiles.length,110);assert.equal(p.profiles.find(r=>r.stat==='Points + Rebounds + Assists').records[0].value,18);assert.equal(p.profiles[0].playerKey,'ncaab:espn:1');assert.equal(profiles([...x.rows,x.rows[0]]).reason,'DUPLICATE_APPEARANCE');});
test('overtime requires verified periods and allowance',()=>{const x=make();x.header.competitions[0].status.period=3;x.header.competitions[0].competitors.forEach(c=>c.linescores.push({displayValue:'8'}));x.boxscore.players[0].statistics[0].athletes[0].stats[0]='44';assert.equal(normalize(x,g,{now}).maxMinutes,45);x.header.competitions[0].competitors[0].linescores.pop();assert.equal(normalize(x,g,{now}).reason,'PERIODS_UNVERIFIED');});
test('wrong team, duplicate players and bad stats fail closed',()=>{let x=make();x.header.competitions[0].competitors[0].team.id='2003';assert.equal(normalize(x,g,{now}).reason,'BOX_TEAM_MISMATCH');x=make();x.boxscore.players[1].statistics[0].athletes[0].athlete.id='1';assert.equal(normalize(x,g,{now}).reason,'PLAYER_IDENTITY_CONFLICT');x=make();x.boxscore.players[0].statistics[0].athletes[0].stats[4]='12';const y=normalize(x,g,{now});assert.equal(y.status,'INSUFFICIENT_TEAM_COVERAGE');assert.equal(y.rows.length,0);assert.equal(y.withheld[0].reason,'STATS_UNVERIFIED');});
test('minutes beyond regulation withheld; missing stats not fabricated',()=>{const x=make();x.boxscore.players[0].statistics[0].athletes[0].stats[0]='41';assert.equal(normalize(x,g,{now}).withheld[0].reason,'MINUTES_UNVERIFIED');x.boxscore.players[0].statistics[0].athletes[0].stats[0]='32';x.boxscore.players[0].statistics[0].athletes[0].stats[5]='--';assert.equal(normalize(x,g,{now}).withheld[0].reason,'STATS_UNVERIFIED');});

test('pilot requests one scoreboard and at most four box scores',async()=>{
 const {pilot}=require('../scripts/audit-ncaab-history.cjs');
 const events=[],boxes=new Map(),calls=[];
 for(let j=0;j<6;j++){
  const e=structuredClone(event),b=make(),id=String(401+j),home=String(2001+2*j),away=String(2002+2*j);
  e.id=id;e.competitions[0].id=id;e.competitions[0].competitors[0].team.id=home;e.competitions[0].competitors[1].team.id=away;
  b.header.id=id;b.header.competitions=structuredClone(e.competitions);
  b.boxscore.players[0].team.id=home;b.boxscore.players[1].team.id=away;
  events.push(e);boxes.set(id,b);
 }
 const fetcher=async url=>{calls.push(url);const u=new URL(url);const body=u.pathname.endsWith('/scoreboard')?{events}:boxes.get(u.searchParams.get('event'));return new Response(JSON.stringify(body),{status:200});};
 const q=await pilot({date,now,fetcher});assert.equal(calls.length,5);assert.equal(q.normalized,4);assert.equal(q.acceptedRows,40);assert.equal(q.statTypes,11);
 assert.ok(calls.every(u=>u.includes('/mens-college-basketball/')));
});

test('shot attempt evidence retained; invalid two-point split withheld without changing core stats',()=>{const q=normalize(make(),g,{now});assert.deepEqual(q.rows[0].shooting,{fgMade:4,fgAttempts:9,threeMade:2,threeAttempts:4,ftMade:1,ftAttempts:2});assert.equal(profiles([{...q.rows[0],shooting:{...q.rows[0].shooting,fgAttempts:1}}]).reason,'HISTORY_INVALID');const x=make();x.boxscore.players[0].statistics[0].athletes[0].stats[1]='4-4';x.boxscore.players[0].statistics[0].athletes[0].stats[2]='2-4';const y=normalize(x,g,{now});assert.equal(y.rows.length,10);assert.equal(y.rows[0].shooting,undefined);assert.equal(y.rows[0].points,11);});

test('schedule timestamp retained; neutral site requires two agreeing boolean fields',()=>{
 const e=structuredClone(event);e.competitions[0].neutralSite=true;
 const game=schedule({events:[e]},{date,now}).games[0],raw=make();raw.header.competitions[0].neutralSite=true;
 const a=normalize(raw,game,{now});assert.equal(a.rows[0].start,'2025-11-10T23:00:00.000Z');assert.equal(a.rows[0].neutralSite,true);
 raw.header.competitions[0].neutralSite=false;assert.equal(normalize(raw,game,{now}).rows[0].neutralSite,null);
 assert.equal(normalize(make(),g,{now}).rows[0].neutralSite,null);
});

test('final margin requires both scores and reconciled period totals; overtime retained separately',()=>{
 const raw=make();raw.header.competitions[0].competitors[0].score='65';raw.header.competitions[0].competitors[1].score='55';
 let x=normalize(raw,g,{now});assert.equal(x.rows[0].finalMargin,10);assert.equal(x.rows.at(-1).finalMargin,-10);assert.equal(x.rows[0].gamePeriods,2);
 raw.header.competitions[0].competitors[0].score='66';x=normalize(raw,g,{now});assert.equal(x.status,'NORMALIZED_BOX_SCORE');assert.ok(x.rows.every(r=>r.finalMargin===null));
});
