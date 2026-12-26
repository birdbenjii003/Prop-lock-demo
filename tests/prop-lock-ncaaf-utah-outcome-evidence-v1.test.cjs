const assert=require('node:assert/strict'),{prove}=require('../scripts/prop-lock-ncaaf-utah-outcome-evidence-v1.cjs'),{team}=require('../scripts/prop-lock-ncaaf-utah-season-matrix-v1.json');
const g={id:'a',date:'2025-09-01',home:team,away:'999'},p={id:'1',gameId:'a',date:g.date,name:'Player One',role:'DEFENSE_STARTER',status:'SAME_GAME_EXACT_NORMALIZED'},r={team,playerId:'1',stats:{'Defensive Interceptions':1}},t={[team]:{'Team fumbles lost':0},999:{'Team interceptions thrown':1,'Team fumbles lost':0}},s={ints:[1,0,0],players:[['Player One',1,0,0]],utahFumbles:[0,0],opponentFumbles:[0,0],url:'https://utahutes.com'};
assert.equal(prove(s,g,[r],[p],t).proofs.length,6);assert.equal(prove({...s,fumbleSourceConflict:true},g,[r],[p],t).proofs.length,3);
assert.throws(()=>prove({...s,ints:[2,0,0]},g,[r],[p],t),/INT_TOTAL_CONFLICT/);
assert.throws(()=>prove(s,g,[r],[{...p,status:'STABLE_ID_NO_SAME_GAME_BOX'}],t),/POSITIVE_INT_IDENTITY/);
assert.throws(()=>prove(s,g,[{...r,stats:{'Defensive Interceptions':0}}],[p],t),/ARCHIVE_INT_CONFLICT/);
