'use strict';
function nbaCacheOperation(mode,operation){
 return new Promise((resolve,reject)=>{
  const request=indexedDB.open('prop-lock-nba-history-v1',1);
  request.onupgradeneeded=()=>request.result.createObjectStore('history');
  request.onerror=()=>reject(request.error);
  request.onblocked=()=>reject(Error('Local storage blocked'));
  request.onsuccess=()=>{
   const db=request.result;
   try{
    const tx=db.transaction('history',mode),q=operation(tx.objectStore('history'));
    tx.oncomplete=()=>{db.close();resolve(q.result)};
    tx.onabort=tx.onerror=()=>{db.close();reject(tx.error||Error('Storage transaction failed'))};
   }catch(e){db.close();reject(e)}
  };
 });
}
const nbaCacheRead=()=>nbaCacheOperation('readonly',s=>s.get('dataset'));
const nbaCacheWrite=text=>nbaCacheOperation('readwrite',s=>s.put({version:1,text},'dataset'));
const nbaCacheClear=()=>nbaCacheOperation('readwrite',s=>s.delete('dataset'));
