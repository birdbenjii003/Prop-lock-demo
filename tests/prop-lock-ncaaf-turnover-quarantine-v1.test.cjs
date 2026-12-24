'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{repair}=require('../scripts/prop-lock-ncaaf-turnover-quarantine-v1.cjs');
test('quarantine duplicate event family, not different plays; ambiguous completed-pass fumble; own recovery separate',()=>{
 const ev=[{id:'12301',text:'pass intercepted A return',type:'Interception'},{id:'12302',text:'pass intercepted A return',type:'Interception'},{id:'45601',text:'pass intercepted A return',type:'Interception'},{id:'78901',text:'QB pass complete to WR QB fumbled',type:'Fumble Recovery (Opponent)'},{id:'99901',text:'fumble',type:'Fumble Recovery (Own)'}];
 const c=(playId,role)=>({playId,role});const q=repair(ev,[c('12301','interception'),c('12302','interception'),c('45601','interception'),...['fumbler','recoverer','opposing_recovery_pair'].map(r=>c('78901',r)),...['fumbler','recoverer','opposing_recovery_pair'].map(r=>c('99901',r))]);
 assert.deepEqual(q.keep,[c('45601','interception'),c('78901','recoverer'),c('99901','fumbler')]);assert.equal(q.reasons.DUPLICATE_TEXT_ID_FAMILY,2);
});
