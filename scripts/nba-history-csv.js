'use strict';
function nbaCsvRows(text){
 const rows=[];let row=[],field='',quoted=false,closed=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;continue;}
  if(c==='"'){if(field||closed)throw Error('Malformed CSV quote');quoted=true;continue;}
  if(c===','||c==='\n'||c==='\r'){row.push(field);field='';closed=false;if(c!==','){if(c==='\r'&&text[i+1]==='\n')i++;rows.push(row);row=[];}continue;}
  if(closed)throw Error('Unexpected character after CSV quote');field+=c;
 }
 if(quoted)throw Error('Unclosed CSV quote');
 if(field||row.length||closed){row.push(field);rows.push(row);}
 return rows;
}
function nbaNormalizeSourceCsv(text){
 const [header,...data]=nbaCsvRows(text.replace(/^\uFEFF/,''));
 const fields={points:'pts',rebounds:'trb',assists:'ast',threes:'fg3m',steals:'stl',blocks:'blk',turnovers:'tov'};
 const required=['game_id','game_date','season_type','player_id','player','team','opponent','did_not_play','minutes',...Object.values(fields)];
 if(!header||new Set(header).size!==header.length||!required.every(k=>header.includes(k)))throw Error('Missing or duplicate source columns');
 const aliases={GS:'GSW',NY:'NYK',NO:'NOP',SA:'SAS',UTAH:'UTA',WSH:'WAS',BRK:'BKN',PHO:'PHX'};
 const team=t=>aliases[t]||t,rows=[],quarantine=[];
 let nonparticipation=0,otherSeasonType=0;
 for(const cells of data){
  if(cells.length!==header.length)throw Error('Malformed CSV row width');
  const r=Object.fromEntries(header.map((h,i)=>[h,cells[i]]));
  if(r.season_type!=='Regular Season'){otherSeasonType++;continue;}
  if(!['true','false'].includes(r.did_not_play))throw Error('Unknown participation flag');
  if(r.did_not_play==='true'){nonparticipation++;continue;}
  if(r.game_date<'2025-10-01'||r.game_date>'2026-04-30')throw Error('Unexpected historical date');
  const v=r.minutes.trim();if(!v){quarantine.push({gameId:r.game_id,playerId:r.player_id});continue;}
  let minutes;
  if(/^\d+:[0-5]\d$/.test(v)){const [m,s]=v.split(':').map(Number);minutes=m+s/60;}
  else if(/^\d+(?:\.\d+)?$/.test(v))minutes=Number(v);
  else throw Error('Unsupported minutes format');
  if(!Number.isFinite(minutes)||minutes>100)throw Error('Invalid minutes');
  if(minutes===0){nonparticipation++;continue;}
  const stats={};for(const [k,f] of Object.entries(fields)){if(!/^\d+$/.test(r[f]))throw Error('Invalid statistic '+f);stats[k]=Number(r[f]);}
  rows.push({playerId:r.player_id,gameId:r.game_id,name:r.player,team:team(r.team),opponent:team(r.opponent),date:r.game_date,completed:true,minutes,...stats});
 }
 const games=new Map(),teams=new Set(),players=new Set();
 for(const r of rows){const g=games.get(r.gameId)||{date:r.date,pairs:new Set(),teams:new Set()};if(g.date!==r.date)throw Error('Conflicting game date');g.pairs.add(r.team+':'+r.opponent);g.teams.add(r.team);games.set(r.gameId,g);teams.add(r.team);players.add(r.playerId);}
 for(const g of games.values()){const [a,b]=g.teams;if(g.teams.size!==2||g.pairs.size!==2||!g.pairs.has(a+':'+b)||!g.pairs.has(b+':'+a))throw Error('Nonreciprocal opponent');}
 const missingRate=quarantine.length/Math.max(1,rows.length+quarantine.length);
 if(teams.size!==30||players.size<400||games.size<1200||rows.length<20000||missingRate>0.005)throw Error('Historical source coverage or missing-minutes gate failed');
 return {rows,quarantine,missingRate,nonparticipation,otherSeasonType,teams:teams.size,players:players.size,games:games.size};
}
if(typeof module!=='undefined')module.exports={nbaCsvRows,nbaNormalizeSourceCsv};
