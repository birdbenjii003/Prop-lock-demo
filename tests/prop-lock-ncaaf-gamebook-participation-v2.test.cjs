'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {retryPlan}=require('../scripts/prop-lock-ncaaf-gamebook-participation-v2.cjs');
const scope=Array.from({length:129},(_,i)=>({gameId:String(i)}));
const prior={report:{contract:'ncaaf-school-participation-gamebook-v1',verifiedOutcomesAdded:0,calibrationVerified:false,projection_enabled:false,parsedGameReports:117,byGame:scope.slice(0,117),failures:scope.slice(117)},matches:Array(4543).fill(null)};
test('only failed reports retried',()=>assert.deepEqual(retryPlan(scope,prior),scope.slice(117)));
test('corrupted scope fails',()=>assert.throws(()=>retryPlan([...scope.slice(1),scope[1]],prior),/PRIOR_SCOPE_CONFLICT/));
test('unsafe prior flags reject',()=>assert.throws(()=>retryPlan(scope,{...prior,report:{...prior.report,projection_enabled:true}}),/STAGE20_CACHE_REQUIRED/));
