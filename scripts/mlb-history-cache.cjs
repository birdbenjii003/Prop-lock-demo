'use strict';
const fs=require('node:fs'),path=require('node:path');
const {normalize}=require('./mlb-history-foundation.cjs');
const MAX_BYTES=128*1024*1024,MAX_GAMES=512;
function readCache(file){
 if(!fs.existsSync(file))return new Map();
 if(fs.statSync(file).size>MAX_BYTES)throw Error('Cache size limit exceeded');
 const data=JSON.parse(fs.readFileSync(file,'utf8'));
 if(data.version!==1||!Array.isArray(data.entries)||data.entries.length>MAX_GAMES)throw Error('Invalid cache envelope');
 const cache=new Map();
 for(const e of data.entries){
  if(!Number.isSafeInteger(e?.game?.gameId)||cache.has(e.game.gameId))throw Error('Invalid cache identity');
  // Revalidation against requested schedule and role evidence happens in collect().
  cache.set(e.game.gameId,e);
 }
 return cache;
}
function writeCache(file,cache){
 if(!(cache instanceof Map)||cache.size>MAX_GAMES)throw Error('Cache game limit exceeded');
 for(const [id,e] of cache){
  if(id!==e.game?.gameId)throw Error('Cache identity mismatch');
  const x=normalize(e.raw,e.game);
  for(const t of [e.game.home,e.game.away])for(const role of ['BATTER','PITCHER'])if(!x.rows.some(r=>r.team===String(t)&&r.role===role))throw Error('Incomplete cache evidence');
 }
 const data=JSON.stringify({version:1,entries:[...cache.values()]});
 if(Buffer.byteLength(data)>MAX_BYTES)throw Error('Cache size limit exceeded');
 fs.mkdirSync(path.dirname(file),{recursive:true});
 const tmp=file+'.'+process.pid+'.tmp';
 try{fs.writeFileSync(tmp,data,{flag:'wx',mode:0o600});fs.renameSync(tmp,file);}finally{if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
}
module.exports={readCache,writeCache};
