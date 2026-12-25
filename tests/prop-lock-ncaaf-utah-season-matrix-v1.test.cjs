const assert=require('node:assert/strict'),{roles}=require('../scripts/prop-lock-ncaaf-utah-season-matrix-v1.cjs');
const a=[{name:'Logan Fano',states:['START']},{name:'Spencer Fano',states:['START']},{name:'Eric Davis',states:['PLAYED']},{name:'Evan Davis',states:['START']}];
const r=roles(a,['L. Fano','E. Davis','Fano'],0);assert.equal(r.mapped.length,2);assert.deepEqual(r.unresolved,['Fano']);