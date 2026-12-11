'use strict';
const id=x=>Number.isSafeInteger(x)&&x>0;
const hand=x=>['L','R'].includes(x)?x:null;
function parse(feed,g){
 const d=feed?.gameData,p=feed?.liveData?.plays?.allPlays;
 if(feed?.gamePk!==g.gameId||d?.teams?.home?.id!==g.home||d?.teams?.away?.id!==g.away||d?.datetime?.officialDate!==g.date||d?.status?.abstractGameState!=='Final'||!Array.isArray(p))throw Error('Game feed identity or completion mismatch');
 const encounters=[],seen=new Set(),withheld={incomplete:0,identity:0,hand:0},pitchTypes={};
 for(const play of p){
  if(play?.about?.isComplete!==true){withheld.incomplete++;continue;}
  const m=play.matchup,index=play.about.atBatIndex,top=play.about.isTopInning;
  if(!id(m?.batter?.id)||!id(m?.pitcher?.id)||!Number.isInteger(index)||index<0||typeof top!=='boolean'||typeof play.result?.eventType!=='string'){withheld.identity++;continue;}
  if(seen.has(index))throw Error('Duplicate completed encounter');seen.add(index);
  const pitchHand=hand(m.pitchHand?.code),batSide=hand(m.batSide?.code);
  if(!pitchHand||!batSide)withheld.hand++;
  const pitches=[];
  for(const e of play.playEvents||[]){
   if(e.isPitch!==true)continue;
   const type=typeof e.details?.type?.code==='string'&&/^[A-Z0-9]{1,4}$/.test(e.details.type.code)?e.details.type.code:null;
   const speed=Number.isFinite(e.pitchData?.startSpeed)&&e.pitchData.startSpeed>0&&e.pitchData.startSpeed<=120?e.pitchData.startSpeed:null;
   pitches.push({type,speed});
   if(type)pitchTypes[type]=(pitchTypes[type]||0)+1;
  }
  encounters.push({gameId:g.gameId,date:g.date,index,batterId:m.batter.id,pitcherId:m.pitcher.id,battingTeam:top?g.away:g.home,pitchingTeam:top?g.home:g.away,pitchHand,batSide,eventType:play.result.eventType,pitches});
 }
 return {encounters,withheld,pitchTypes,venueId:id(d.venue?.id)?d.venue.id:null,weather:{condition:typeof d.weather?.condition==='string'?d.weather.condition:null,temp:typeof d.weather?.temp==='string'||Number.isFinite(d.weather?.temp)?d.weather.temp:null,wind:typeof d.weather?.wind==='string'?d.weather.wind:null},limitations:['Completed encounter records are not yet official plate appearance denominators.','Pitch type and velocity are observed metadata, not calibrated traits.']};
}
function starterHands(parsed,rows){
 const hands=new Map();
 for(const e of parsed.encounters){
  const key=JSON.stringify([e.gameId,e.pitcherId,e.pitchingTeam]);const a=hands.get(key)||new Set();a.add(e.pitchHand);hands.set(key,a);
 }
 return rows.filter(r=>r.role==='PITCHER'&&r.pitchingRole==='STARTER').map(r=>{
  const a=hands.get(JSON.stringify([Number(r.gameId),r.playerId,Number(r.team)]));
  return {...r,throwsHand:a?.size===1&&['L','R'].includes([...a][0])?[...a][0]:null};
 });
}
module.exports={parse,starterHands};
