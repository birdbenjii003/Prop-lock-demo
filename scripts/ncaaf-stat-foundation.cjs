'use strict';
const {inspect}=require('./ncaaf-source-foundation.cjs');
const id=x=>typeof x==='string'&&/^[1-9]\d*$/.test(x);
const integer=(x,signed=false)=>typeof x==='string'||typeof x==='number'?((signed?/^-?\d+$/:/^\d+$/).test(String(x))&&Number.isSafeInteger(Number(x))&&Math.abs(Number(x))<=1000?Number(x):null):null;
const half=x=>/^(?:\d+)(?:\.0|\.5)?$/.test(String(x))&&Number(x)<=1000?Number(x):null;
const pair=x=>{const m=typeof x==='string'&&x.match(/^(\d+)\/(\d+)$/);if(!m)return null;const a=integer(m[1]),b=integer(m[2]);return a!==null&&b!==null&&a<=b?[a,b]:null;};
const defs={
 passing:{'Passing Yards':['passingYards','signed'],'Passing TDs':['passingTouchdowns'],'Interceptions':['interceptions']},
 rushing:{'Carries':['rushingAttempts'],'Rushing Yards':['rushingYards','signed'],'Rushing TDs':['rushingTouchdowns'],'Longest Rush':['longRushing','signed']},
 receiving:{'Receptions':['receptions'],'Receiving Yards':['receivingYards','signed'],'Receiving TDs':['receivingTouchdowns'],'Longest Reception':['longReception','signed']},
 fumbles:{'Fumbles':['fumbles'],'Fumbles Lost':['fumblesLost'],'Fumbles Recovered':['fumblesRecovered']},
 defensive:{'Total Tackles':['totalTackles'],'Solo Tackles':['soloTackles'],'Sacks':['sacks','half'],'Tackles for Loss':['tacklesForLoss','half'],'Passes Defended':['passesDefended'],'QB Hurries':['hurries'],'Defensive TDs':['defensiveTouchdowns']},
 interceptions:{'Defensive Interceptions':['interceptions'],'Interception Yards':['interceptionYards','signed'],'Interception TDs':['interceptionTouchdowns']},
 kickReturns:{'Kick Returns':['kickReturns'],'Kick Return Yards':['kickReturnYards','signed'],'Longest Kick Return':['longKickReturn','signed'],'Kick Return TDs':['kickReturnTouchdowns']},
 puntReturns:{'Punt Returns':['puntReturns'],'Punt Return Yards':['puntReturnYards','signed'],'Longest Punt Return':['longPuntReturn','signed'],'Punt Return TDs':['puntReturnTouchdowns']},
 kicking:{'Kicking Points':['totalKickingPoints'],'Longest Field Goal':['longFieldGoalMade']},
 punting:{'Punts':['punts'],'Punt Yards':['puntYards','signed'],'Punt Touchbacks':['touchbacks'],'Punts Inside 20':['puntsInside20'],'Longest Punt':['longPunt','signed']}
};
const EXTRA={passing:['Completions','Passing Attempts'],kicking:['Field Goals Made','Field Goal Attempts','Extra Points Made','Extra Point Attempts']};
const STATS=[...Object.entries(defs).flatMap(([k,x])=>[...Object.keys(x),...(EXTRA[k]??[])]),'Rushing + Receiving Yards'];
function category(name,get){
 if(!Object.hasOwn(defs,name))return null;
 const out={};for(const [label,[key,type]] of Object.entries(defs[name])){const raw=get(key),v=type==='half'?half(raw):integer(raw,type==='signed');if(v!==null)out[label]=v;}
 if(name==='passing'){const p=pair(get('completions/passingAttempts'));if(p){out.Completions=p[0];out['Passing Attempts']=p[1];if((out['Passing TDs']??0)>p[0]||(out.Interceptions??0)>p[1]||((out['Passing TDs']??0)+(out.Interceptions??0)>p[1]))return null;}}
 if(name==='kicking'){for(const [key,m,a] of [['fieldGoalsMade/fieldGoalAttempts','Field Goals Made','Field Goal Attempts'],['extraPointsMade/extraPointAttempts','Extra Points Made','Extra Point Attempts']]){const p=pair(get(key));if(p){out[m]=p[0];out[a]=p[1];}}if(Object.hasOwn(out,'Kicking Points')&&Object.hasOwn(out,'Field Goals Made')&&Object.hasOwn(out,'Extra Points Made')&&out['Kicking Points']!==3*out['Field Goals Made']+out['Extra Points Made'])return null;}
 for(const [a,b] of [['Carries','Rushing TDs'],['Receptions','Receiving TDs'],['Fumbles','Fumbles Lost'],['Total Tackles','Solo Tackles'],['Defensive Interceptions','Interception TDs'],['Kick Returns','Kick Return TDs'],['Punt Returns','Punt Return TDs'],['Punts','Punt Touchbacks'],['Punts','Punts Inside 20']])if(Object.hasOwn(out,a)&&Object.hasOwn(out,b)&&out[b]>out[a])return null;
 return Object.keys(out).length?out:null;
}
function normalize(raw,game,{now=Date.now()}={}){
 const checked=inspect(raw,game,{now});if(checked.status!=='SOURCE_BOX_IDENTITY_VERIFIED')return {...checked,rows:[]};
 const byPlayer=new Map(),withheld={},acceptedCategories={};const reject=k=>{withheld[k]=(withheld[k]??0)+1;};
 const sides=raw.header.competitions[0].competitors,score=team=>integer(sides.find(s=>s.team.id===team)?.score);
 for(const g of raw.boxscore.players){
  const team=g.team.id,opponent=team===game.home?game.away:game.home,seenCats=new Set();
  for(const s of g.statistics){
   if(!Object.hasOwn(defs,s.name))continue;
   if(seenCats.has(s.name)||g.statistics.filter(x=>x.name===s.name).length!==1||!Array.isArray(s.keys)||new Set(s.keys).size!==s.keys.length||!Array.isArray(s.athletes)){reject('CATEGORY_SCHEMA');continue;}seenCats.add(s.name);
   const counts=new Map();for(const a of s.athletes){const k=a.athlete?.id;counts.set(k,(counts.get(k)??0)+1);}
   for(const a of s.athletes){
    const pid=a.athlete?.id,name=a.athlete?.displayName??a.athlete?.fullName;if(!id(pid)||counts.get(pid)!==1||typeof name!=='string'||!name.trim()||!Array.isArray(a.stats)||a.stats.length!==s.keys.length){reject('ROW_IDENTITY_OR_SHAPE');continue;}
    if(a.didNotPlay===true){reject('DID_NOT_PLAY');continue;}
    const stats=category(s.name,k=>s.keys.includes(k)?a.stats[s.keys.indexOf(k)]:null);if(!stats){reject('CATEGORY_STATS');continue;}
    const row=byPlayer.get(pid)??{sport:'NCAAF',provider:'ESPN',playerId:pid,playerKey:'ncaaf:espn:'+pid,name,gameId:game.id,date:game.date,start:game.start,team,opponent,venueSide:team===game.home?'home':'away',neutralSite:game.neutralSite??null,finalMargin:score(team)!==null&&score(opponent)!==null?score(team)-score(opponent):null,completed:true,stats:{},categories:[],snaps:null,targets:null};
    if(row.team!==team||row.name!==name){reject('PLAYER_METADATA_CONFLICT');continue;}
    Object.assign(row.stats,stats);row.categories.push(s.name);byPlayer.set(pid,row);acceptedCategories[s.name]=(acceptedCategories[s.name]??0)+1;
   }
  }
 }
 const rows=[...byPlayer.values()];for(const r of rows)if(Object.hasOwn(r.stats,'Rushing Yards')&&Object.hasOwn(r.stats,'Receiving Yards'))r.stats['Rushing + Receiving Yards']=r.stats['Rushing Yards']+r.stats['Receiving Yards'];
 return {status:rows.length?'NORMALIZED_OBSERVED_STATS':'NO_NORMALIZED_STATS',rows,withheld,acceptedCategories,completeParticipationVerified:false,projection_enabled:false};
}
module.exports={normalize,STATS,category};
