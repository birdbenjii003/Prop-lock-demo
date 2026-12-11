'use strict';
const assert=require('node:assert/strict');
const {acquire}=require('./nhl-current-context.cjs');
(async()=>{
 const now=new Date(),year=now.getUTCFullYear()-(now.getUTCMonth()<6?1:0);
 const x=await acquire({team:10,club:'TOR',season:String(year)+String(year+1)});
 console.log('NHL_CURRENT_CONTEXT_AUDIT',JSON.stringify(x));
 assert.ok(x.requests>=1&&x.requests<=2);
 assert.ok(x.status==='MATCHED_SCHEDULE_CONTEXT'||x.reason==='NO_ELIGIBLE_UPCOMING_GAME','Schedule source not accepted: '+x.reason);
 if(x.status==='MATCHED_SCHEDULE_CONTEXT'){assert.equal(x.requests,2);assert.equal(x.startingGoalie,'UNKNOWN');assert.equal(x.playerAvailability,'UNKNOWN');assert.equal(x.adjustment,null);assert.ok(x.teamRest&&x.opponentRest);}
})().catch(e=>{console.error(e);process.exitCode=1;});
