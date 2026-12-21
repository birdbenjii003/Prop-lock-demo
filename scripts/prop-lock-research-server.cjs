'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {openRetainedBrain}=require('./prop-lock-retained-brain.cjs');
const {importMarkets}=require('./prop-lock-market-import.cjs');
const {createMarketSource}=require('./prop-lock-sgo-source.cjs');
const {reviewProviderSnapshot}=require('./prop-lock-provider-identity.cjs');
const {loadCrosswalk}=require('./prop-lock-identity-crosswalk.cjs');
const {createScheduleSource,attachScheduleReview}=require('./prop-lock-market-schedule.cjs');
const {createRosterSource}=require('./prop-lock-market-roster.cjs');
const {createAvailabilitySource}=require('./prop-lock-market-availability.cjs');
const ROOT=path.join(__dirname,'..','research-ui');
const files={'/':['index.html','text/html; charset=utf-8'],'/research.css':['research.css','text/css; charset=utf-8'],'/research.js':['research.js','text/javascript; charset=utf-8']};
const limit=16384;
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"};
function send(res,status,data){res.writeHead(status,{...headers,'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));}
const error=(res,status,reason)=>send(res,status,{status:'UNAVAILABLE',reason});
async function body(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??''))throw Error('JSON_REQUIRED');
 let size=0,chunks=[];
 for await(const c of req){size+=c.length;if(size>limit)throw Error('REQUEST_TOO_LARGE');chunks.push(c);}
 let x;try{x=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw Error('INVALID_JSON');}
 if(!x||typeof x!=='object'||Array.isArray(x))throw Error('INVALID_INPUT');return x;
}
function createResearchServer(session,{marketSource=createMarketSource(),identityCrosswalk=loadCrosswalk(),scheduleSource=createScheduleSource(),rosterSource=createRosterSource(),availabilitySource=createAvailabilitySource()}={}){
 if(!session||!Array.isArray(session.coverage))throw Error('RETAINED_SESSION_REQUIRED');
 return http.createServer(async(req,res)=>{
  // Local-only: reject external Host headers and cross-origin requests.
  const local=req.socket.localPort,host=req.headers.host;
  if(!['127.0.0.1:'+local,'localhost:'+local].includes(host))return error(res,403,'LOCAL_HOST_REQUIRED');
  if(req.headers.origin&&req.headers.origin!=='http://'+host)return error(res,403,'SAME_ORIGIN_REQUIRED');
  const url=req.url;
  if(req.method==='GET'&&Object.hasOwn(files,url)){
   const [name,type]=files[url];res.writeHead(200,{...headers,'Content-Type':type});return res.end(fs.readFileSync(path.join(ROOT,name)));
  }
  if(req.method==='GET'&&url==='/api/session')return send(res,200,{status:session.status,asOf:session.asOf,nflThrough:session.nflThrough,coverage:session.coverage,providerConfigured:marketSource.enabled(),projection_enabled:false,marketLineVerified:false,calibrationVerified:false});
  const methods={'/api/search':'search','/api/research':'research','/api/method':'method','/api/scan':'scan','/api/market-import':'marketImport','/api/provider-markets':'providerMarkets'};
  if(req.method!=='POST'||!Object.hasOwn(methods,url))return error(res,404,'NOT_FOUND');
  try{
   const x=await body(req),method=methods[url];
   const result=method==='providerMarkets'?await availabilitySource.check(await rosterSource.check(await attachScheduleReview(reviewProviderSnapshot(session,await marketSource.snapshot(x),{crosswalk:identityCrosswalk}),scheduleSource))):method==='marketImport'?importMarkets(session,x):session[method](x);return send(res,200,result);
  }catch(e){if(!res.destroyed)error(res,400,['JSON_REQUIRED','REQUEST_TOO_LARGE','INVALID_JSON','INVALID_INPUT'].includes(e.message)?e.message:'REQUEST_FAILED');}
 });
}
async function main(){
 const session=await openRetainedBrain();
 const port=Number(process.env.PROP_LOCK_PORT??8787);
 if(!Number.isInteger(port)||port<1024||port>65535)throw Error('INVALID_PORT');
 const server=createResearchServer(session);
 server.listen(port,'127.0.0.1',()=>console.log('Prop Lock private research: http://127.0.0.1:'+port+' — '+session.status));
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={createResearchServer};
