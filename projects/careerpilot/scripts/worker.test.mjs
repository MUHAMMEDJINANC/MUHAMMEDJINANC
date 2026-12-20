import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';
const root='https://careerpilot.test';
const source={id:'c9f66167-720c-4bc6-9ffc-522f2afdc3f0',provider:'Greenhouse',board:'example',company:'QA Employer',enabled:true};
const rows=new Map([['one',{state:JSON.stringify({sources:[source]}),revision:1}],['two',{state:JSON.stringify({sources:[]}),revision:1}]]);
const attempts=new Map();
const env={DB:{prepare(sql){return {bind(...args){return {async first(){return rows.get(args[0])},async run(){if(sql.startsWith('INSERT INTO feed_runs')){const key=args[0]+':'+args[1];if(attempts.has(key)&&attempts.get(key)>args[3])return {meta:{changes:0}};attempts.set(key,args[2]);return {meta:{changes:1}}}throw Error('Unexpected SQL '+sql)}}}}}}};
function req(user,body,origin=root){return new Request(root+'/api/discover',{method:'POST',headers:{...(user?{'oai-authenticated-user-id':user,'oai-authenticated-user-email':user+'@example.test','x-careerpilot-workspace':user}:{}),origin,'content-type':'application/json'},body:JSON.stringify(body)})}
test('public feed discovery is scoped to user, supports official fixed HTTPS API only, and rate limits',async()=>{
  let calls=0;const old=globalThis.fetch;
  globalThis.fetch=async(url,options)=>{calls++;assert.equal(url,'https://boards-api.greenhouse.io/v1/boards/example/jobs?content=true');assert.equal(options.method,'GET');assert.equal(options.redirect,'error');assert.deepEqual(options.headers,{Accept:'application/json'});return new Response(JSON.stringify({jobs:[{id:1,internal_job_id:10,title:'Data Engineer',location:{name:'Bangalore'},content:'&lt;p&gt;Python &amp; SQL&lt;/p&gt;',absolute_url:'https://job-boards.greenhouse.io/example/jobs/1'},{id:2,internal_job_id:null,title:'Prospect',absolute_url:'https://job-boards.greenhouse.io/example/jobs/2'},{id:3,title:'Unsafe',absolute_url:'javascript:alert(1)'}]}),{headers:{'content-type':'application/json'}})};
  try{
    assert.equal((await worker.fetch(req(null,{sourceId:source.id}),env)).status,401);
    assert.equal((await worker.fetch(req('one',{sourceId:source.id},'https://wrong.test'),env)).status,403);
    assert.equal((await worker.fetch(req('two',{sourceId:source.id}),env)).status,404);
    assert.equal((await worker.fetch(req('one',{sourceId:'https://foo.invalid'}),env)).status,400);
    const res=await worker.fetch(req('one',{sourceId:source.id}),env);assert.equal(res.status,200);
    const out=await res.json();assert.equal(out.total,3);assert.equal(out.jobs.length,1);assert.equal(out.jobs[0].description,'Python & SQL');assert.equal(out.jobs[0].title,'Data Engineer');assert.equal(out.jobs[0].sourceId,source.id);
    assert.equal((await worker.fetch(req('one',{sourceId:source.id}),env)).status,429);assert.equal(calls,1);
  }finally{globalThis.fetch=old}
});
test('static app and authentication routes stay available',async()=>{
  const r=await worker.fetch(new Request(root),env);assert.equal(r.status,200);assert.match(await r.text(),/CareerPilot/);
  assert.equal((await worker.fetch(new Request(root+'/api/state'),env)).status,401);
});

test('hosted discovery queues a match once, honors opt-in, and preserves existing application status',async()=>{
 const rid='c9f66167-720c-4bc6-9ffc-522f2afdc3f1';
 const initial={profile:{weights:[35,20,20,15,10],target:100,threshold:50,titles:'Data Engineer',skills:'Python, SQL',locations:'Bangalore',workMode:'Any'},resumes:[{id:rid,name:'Data resume',text:'Data Engineer Python SQL ETL data pipelines',skills:['Python','SQL']}],jobs:[],portals:[],events:[],sources:[source],automation:{matchOnly:true,autoQueue:true,autoRefresh:false,backgroundEnabled:false,interval:30,maxImport:30}};
 let row={user_id:'owner',state:JSON.stringify(initial),revision:1};
 const db={prepare(sql){return {bind(...args){return {
  async first(){if(sql.startsWith('SELECT user_id,state'))return args[0]==='owner'?row:null;throw Error(sql)},
  async all(){if(sql.includes('json_extract'))return {results:JSON.parse(row.state).automation.backgroundEnabled?[row]:[]};throw Error(sql)},
  async run(){if(sql.startsWith('INSERT INTO discovery_locks')||sql.startsWith('INSERT INTO feed_runs')||sql.startsWith('DELETE FROM discovery_locks'))return {meta:{changes:1}};
   if(sql.startsWith('UPDATE workspaces')){if(args[1]!=='owner'||args[2]!==row.revision)return {meta:{changes:0}};row={...row,state:args[0],revision:row.revision+1};return {meta:{changes:1}}}throw Error(sql)}
 }},async all(){if(sql.includes('json_extract'))return {results:JSON.parse(row.state).automation.backgroundEnabled?[row]:[]};throw Error(sql)}}}};
 const call=(route,user='owner')=>worker.fetch(new Request(root+route,{method:'POST',headers:user?{'oai-authenticated-user-id':user,'x-careerpilot-workspace':user,origin:root}:{}}),{DB:db});
 const old=globalThis.fetch;
 globalThis.fetch=async()=>new Response(JSON.stringify({jobs:[{id:1,title:'Data Engineer',location:{name:'Bangalore'},content:'Data Engineer Python SQL ETL data pipelines',absolute_url:'https://job-boards.greenhouse.io/example/jobs/1'},{id:1,title:'Data Engineer',location:{name:'Bangalore'},content:'Data Engineer Python SQL ETL data pipelines',absolute_url:'https://job-boards.greenhouse.io/example/jobs/1?utm_source=test'},{id:2,title:'Sales Manager',location:{name:'Bangalore'},content:'Sales',absolute_url:'https://job-boards.greenhouse.io/example/jobs/2'}]}));
 try{
  assert.equal((await call('/api/background/run',null)).status,401);
  assert.equal((await call('/api/background/scheduled-run',null)).status,401);
  const res=await call('/api/background/run');assert.equal(res.status,200);const out=await res.json();assert.equal(out.report.imported,1);assert.equal(out.report.queued,1);
  const saved=JSON.parse(row.state);assert.equal(saved.jobs.length,1);assert.equal(saved.jobs[0].status,'Queued for review');assert.equal(saved.lastScan.mode,'server');
  saved.jobs[0].status='Applied (self-reported)';saved.automation.backgroundEnabled=true;saved.lastScan.at='2020-01-01T00:00:00Z';row.state=JSON.stringify(saved);
  assert.equal((await call('/api/background/scheduled-run',null)).status,401);
  assert.equal((await call('/api/background/scheduled-run')).status,404);
  const another=await call('/api/background/run');assert.equal(another.status,200);
  const final=JSON.parse(row.state);assert.equal(final.jobs.length,1);assert.equal(final.jobs[0].status,'Applied (self-reported)');assert.equal(row.revision,3);
 }finally{globalThis.fetch=old}
});
test('profile linking is disabled without credentials, uses one-time per-user state, and never saves tokens',async()=>{
 const attempts=new Map(),links=new Map();
 const db={prepare(sql){return {bind(...args){return {
  async all(){if(sql.startsWith('SELECT provider'))return {results:[...links.values()].filter(x=>x.user_id===args[0])};throw Error(sql)},
  async first(){if(sql.startsWith('SELECT verifier')){const v=attempts.get(args[0]);return v&&v.uid===args[1]&&v.p===args[2]&&v.exp>args[3]?{verifier:v.verifier}:null}throw Error(sql)},
  async run(){if(sql.startsWith('DELETE FROM oauth_states WHERE expires_at')){for(const [k,v] of attempts)if(v.exp<args[0]||(v.uid===args[1]&&v.p===args[2]))attempts.delete(k);return {meta:{changes:1}}}
   if(sql.startsWith('INSERT INTO oauth_states')){attempts.set(args[0],{uid:args[1],p:args[2],exp:args[3],verifier:args[4]});return {meta:{changes:1}}}
   if(sql.startsWith('DELETE FROM oauth_states WHERE state_hash')){const v=attempts.get(args[0]);if(!v||v.uid!==args[1]||v.p!==args[2])return {meta:{changes:0}};attempts.delete(args[0]);return {meta:{changes:1}}}
   if(sql.startsWith('INSERT INTO portal_links')){links.set(args[0]+args[1],{user_id:args[0],provider:args[1],subject:args[2],email:args[3],display_name:args[4],linked_at:args[5]});assert.equal(args.length,6);return {meta:{changes:1}}}throw Error(sql)}
 }}}},async batch(statements){return Promise.all(statements.map(x=>x.run()))}};
 const env={DB:db,INDEED_CLIENT_ID:'client',INDEED_CLIENT_SECRET:'secret'};
 const call=(path,method='GET',user='owner')=>worker.fetch(new Request(root+path,{method,headers:user?{'oai-authenticated-user-id':user,'x-careerpilot-workspace':user,origin:root}:{}}),env);
 try{
  assert.equal((await call('/api/integrations/linkedin/start','POST')).status,503);
  const started=await call('/api/integrations/indeed/start','POST');assert.equal(started.status,200);
  const auth=new URL((await started.json()).authorizationUrl);assert.equal(auth.origin,'https://secure.indeed.com');assert.equal(auth.searchParams.get('scope'),'email');assert.equal(auth.searchParams.get('code_challenge_method'),'S256');assert.ok(!auth.href.includes('secret'));
  const state=auth.searchParams.get('state'),cb='/api/integrations/indeed/callback?state='+state+'&code=code';
  assert.match((await call(cb,'GET','other')).headers.get('location'),/link=invalid/);
  const old=globalThis.fetch;let count=0;
  globalThis.fetch=async (url,opts)=>{count++;if(count===1){assert.equal(url,'https://apis.indeed.com/oauth/v2/tokens');assert.ok(opts.body.get('code_verifier'));return Response.json({access_token:'secret-token'})}assert.equal(url,'https://secure.indeed.com/v2/api/userinfo');assert.equal(opts.headers.Authorization,'Bearer secret-token');return Response.json({sub:'provider-sub',email:'owner@example.test'})};
  try{assert.match((await call(cb)).headers.get('location'),/link=success/);assert.match((await call(cb)).headers.get('location'),/link=invalid/);assert.equal(count,2);assert.ok(!JSON.stringify([...links.values()]).includes('secret-token'));const status=await (await call('/api/integrations')).json();assert.equal(status.providers.find(x=>x.id==='indeed').linked.email,'owner@example.test');assert.equal(status.providers.find(x=>x.id==='indeed').applications,false)}finally{globalThis.fetch=old}
 }finally{}
});

test('extension download has a valid ZIP signature and attachment headers',async()=>{
 const r=await worker.fetch(new Request(root+'/careerpilot-browser-assistant.zip'),env);
 assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'application/zip');assert.match(r.headers.get('content-disposition'),/attachment/);
 const b=new Uint8Array(await r.arrayBuffer());assert.deepEqual([...b.slice(0,4)],[80,75,3,4]);assert.ok(b.length>5000);
});
test('browser assistant blocks major job boards and accepts only reviewed local kit fields',async()=>{
 const {allowedForFill,cleanKit}=await import('../browser_extension/policy.js');
 for(const url of ['https://www.linkedin.com/jobs','https://in.indeed.com/','https://www.naukri.com/','https://www.foundit.in/','https://www.glassdoor.co.in/','https://careerpilot-job-workspace.arcaneledge1024.chatgpt.site/','http://careers.example.com/','file:///tmp/test'])assert.equal(allowedForFill(url),false,url);
 assert.equal(allowedForFill('https://careers.example.com/apply'),true);
 assert.throws(()=>cleanKit({candidate:{}}));
 const kit=cleanKit({schema:'careerpilot-application-kit-v1',candidate:{fullName:'Candidate',email:'candidate@example.test',password:'do-not-import',token:'do-not-import'},job:{url:'javascript:alert(1)'}});
 assert.equal(kit.candidate.fullName,'Candidate');assert.equal(kit.candidate.password,undefined);assert.equal(kit.candidate.token,undefined);assert.equal(kit.job.url,'');
});

test('browser and extension public readers use identical fixed endpoints and no credentials',async()=>{
 const {readFeed,validateFeed}=await import('../browser_extension/public-reader.js');
 const f={...source};assert.equal(validateFeed(f),true);
 for(const board of ['https://invalid.test','../evil','example?x=1'])assert.equal(validateFeed({...f,board}),false);
 const endpoints={Greenhouse:'https://boards-api.greenhouse.io/v1/boards/example/jobs?content=true',Lever:'https://api.lever.co/v0/postings/example?mode=json','Lever EU':'https://api.eu.lever.co/v0/postings/example?mode=json',Ashby:'https://api.ashbyhq.com/posting-api/job-board/example'};
 for(const [provider,url] of Object.entries(endpoints)){
  const result=await readFeed({...f,provider},async (href,opts)=>{
   assert.equal(href,url);assert.equal(opts.credentials,'omit');assert.equal(opts.referrerPolicy,'no-referrer');assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');
   return Response.json(provider.startsWith('Lever')?[]:{jobs:[]});
  });
  assert.equal(result.total,0);
 }
 await assert.rejects(readFeed(f,async()=>{throw new TypeError('network') }),/could not be reached/);
 await assert.rejects(readFeed(f,async()=>new Response('',{status:429})),/rate limit/);
 const js=await worker.fetch(new Request(root+'/public-feed-client.js'),env);assert.equal(js.status,200);assert.match(await js.text(),/export \{readFeed,validateFeed\}/);
 const html=await worker.fetch(new Request(root),env);assert.match(html.headers.get('content-security-policy'),/connect-src 'self' https:\/\/boards-api.greenhouse.io https:\/\/api.lever.co/);
});
test('extension bridge only accepts the CareerPilot origin and validated public boards',async()=>{
 let listener;globalThis.chrome={runtime:{onMessage:{addListener(fn){listener=fn}}}};
 const old=globalThis.fetch;
 try{
  await import('../browser_extension/background.js');
  const sender={url:'https://careerpilot-job-workspace.arcaneledge1024.chatgpt.site/',frameId:0};
  const message={channel:'careerpilot-public-feed-v1',type:'read',feed:source};
  assert.equal(listener(message,{...sender,url:'https://other.test/'},()=>assert.fail('Unexpected response')),false);
  assert.equal(listener(message,{...sender,frameId:1},()=>assert.fail('Unexpected response')),false);
  listener({...message,type:'ping'},sender,r=>assert.equal(r.version,'1.3.0'));
  listener({...message,feed:{...source,board:'https://untrusted.test'}},sender,r=>assert.equal(r.ok,false));
  globalThis.fetch=async (url,o)=>{assert.equal(url,'https://boards-api.greenhouse.io/v1/boards/example/jobs?content=true');assert.equal(o.credentials,'omit');return Response.json({jobs:[]})};
  const out=await new Promise(resolve=>assert.equal(listener(message,sender,resolve),true));assert.equal(out.ok,true);assert.equal(out.result.total,0);
  listener(message,sender,r=>assert.equal(r.ok,false));
 }finally{globalThis.fetch=old;delete globalThis.chrome}
});

test('eligibility recognizes experience and Bengaluru aliases, flags senior/unknown and foreign locations',async()=>{
 const {eligibility,experienceRequirement}=await import('../ui/eligibility.js');
 const p={experience:'2',locations:'Bengaluru, Bangalore',workMode:'Any',relocate:'Any'};
 const job={title:'Software Engineer I',description:'Minimum qualifications\nBackend engineer with 1+ years of experience.\nPreferred qualifications\n5+ years of experience in AI.',location:'Hybrid - Bangalore, India',workMode:'Hybrid'};
 assert.equal(experienceRequirement(job),1);assert.equal(eligibility(job,p).level,'eligible');
 assert.equal(eligibility({...job,description:'Minimum 3+ years of experience in data engineering.'},p).level,'blocked');
 assert.equal(eligibility({...job,title:'Principal Software Engineer'},p).level,'review');
 assert.equal(eligibility({...job,location:'Warsaw, Poland'},p).level,'blocked');
 assert.equal(eligibility({...job,workMode:'Remote',location:'Remote - USA'},p).level,'review');
 assert.equal(eligibility({...job,description:'Build modern APIs.'},p).level,'review');
 assert.equal(eligibility(job,{...p,experience:''}).level,'review');
});
test('v1.2 kit retains only reviewed screening answers and limits autofill to the chosen application URL',async()=>{
 const {cleanKit,matchesKitPage}=await import('../browser_extension/policy.js');
 const url='https://jobs.ashbyhq.com/example/123/application';
 assert.ok(matchesKitPage(url,url));
 assert.ok(!matchesKitPage('https://jobs.ashbyhq.com/other/another/application',url));
 assert.ok(!matchesKitPage('https://example.com/application',url));
 const k=cleanKit({schema:'careerpilot-application-kit-v1',candidate:{firstName:'J',password:'secret'},job:{url},answers:[{question:'Notice period',answer:'Immediate',token:'no'},{question:'No answer',answer:''}]});
 assert.deepEqual(k.answers,[{question:'Notice period',answer:'Immediate'}]);assert.equal(k.candidate.password,undefined);
});

test('application queue and reusable profile render eligibility and transfer controls',async()=>{
 const {readFile}=await import('node:fs/promises');const vm=await import('node:vm');
 const {eligibility,experienceRequirement}=await import('../ui/eligibility.js');
 const code=(await readFile('ui/app.js','utf8')).replace(/^import .+;\n/gm,'').split('load().then(()=>')[0];
 const element={addEventListener(){}};const ctx=vm.createContext({document:{querySelector:()=>element},setInterval:()=>0,setTimeout:()=>0,clearTimeout(){},structuredClone,URL,crypto,eligibility,experienceRequirement});
 vm.runInContext(code,ctx);
 const output=vm.runInContext(`state.profile={...state.profile,experience:'2',locations:'Bengaluru',titles:'Software Engineer',skills:'Python'};state.resumes=[{id:'r',name:'Resume',text:'Software Engineer Python',skills:['Python']}];state.jobs=[{id:'a',title:'Software Engineer',company:'Example',location:'Bangalore',workMode:'Hybrid',description:'1+ years of experience Python',url:'https://jobs.ashbyhq.com/example/job/application',status:'Queued for review',skills:'Python'}];applicationQueue()`,ctx);
 assert.match(output,/Start application automation/);assert.match(output,/Prepare eligible jobs/);assert.match(output,/Experience &amp; location match/);
 assert.match(vm.runInContext('applicationProfile()',ctx),/Suggest from resume/);
 vm.runInContext('render=()=>{};applicationKitForm(state.jobs[0]);',ctx);
 assert.match(vm.runInContext('modal',ctx),/Send to Chrome assistant/);
});

test('batch prepares supported eligible employer forms in sequence and persists only explicit outcomes',async()=>{
 const {createBatchController,cleanBatch,supportedJobURL}=await import('../browser_extension/batch.js');
 const id1='c9f66167-720c-4bc6-9ffc-522f2afdc3f0',id2='c9f66167-720c-4bc6-9ffc-522f2afdc3f1',id3='c9f66167-720c-4bc6-9ffc-522f2afdc3f2';
 const kit=(url,title)=>({schema:'careerpilot-application-kit-v1',candidate:{firstName:'Example',email:'test@example.test'},job:{url,title,company:'Example'},resumeName:'Resume',answers:[]});
 const input={id:id3,owner:'owner',entries:[{jobId:id1,kit:kit('https://jobs.ashbyhq.com/example/first/application','First')},{jobId:id2,kit:kit('https://job-boards.greenhouse.io/example/jobs/2','Second')}]};
 assert.equal(supportedJobURL('https://www.linkedin.com/jobs/2'),false);
 assert.equal(supportedJobURL('https://jobs.ashbyhq.com.evil.test/example/2'),false);
 assert.throws(()=>cleanBatch({...input,entries:[{jobId:id1,kit:kit('https://evil.test/a/b','Bad')}]}),/supported application/);
 assert.equal(cleanBatch({...input,entries:[input.entries[0],input.entries[0]]}).entries.length,1);
 const storage={};const session={async get(k){return {[k]:structuredClone(storage[k])}},async set(obj){Object.assign(storage,structuredClone(obj))},async remove(k){delete storage[k]}};
 const opened=[];const tabs={async create(o){opened.push(o.url);return {id:5}},async update(id,o){assert.equal(id,5);opened.push(o.url);return {id}}};
 const controller=createBatchController(session,tabs);
 let b=await controller.start(input);assert.equal(b.status,'running');assert.equal(b.results.length,0);assert.equal(b.current.jobId,id1);assert.equal(opened.length,1);assert.equal(storage.kit.job.title,'First');
 await assert.rejects(controller.start(input),/Finish or cancel/);
 await assert.rejects(controller.status('other'),/another workspace/);
 b=await controller.action('pause','Verification needed',5,id1);assert.equal(b.status,'paused');assert.equal(b.index,0);assert.equal(b.results[0].outcome,'verification');
 const prior=b.results[0].eventId;
 b=await controller.action('resume','',5,id1);assert.equal(b.status,'running');assert.equal(opened.length,1);
 b=await controller.action('submitted','',5,id1);assert.equal(b.index,1);assert.equal(b.results[0].outcome,'submitted');assert.equal(storage.kit.job.title,'Second');assert.equal(opened.length,2);
 b=await controller.ack('owner',id3,[prior]);assert.equal(b.results.length,1);
 await assert.rejects(controller.action('submitted','',5,id1),/advanced/);
 b=await controller.action('failed','Form unavailable',5,id2);assert.equal(b.status,'complete');assert.equal(b.index,2);assert.equal(b.results.length,2);assert.equal(storage.kit,undefined);
 await assert.rejects(controller.start(input),/synchronize/);
 b=await controller.ack('owner',id3,b.results.map(x=>x.eventId));assert.equal(b.results.length,0);
});

test('public registration protects private records and rejects stale-account writes',async()=>{
 const stored=new Map([['alice',{state:JSON.stringify({profile:{name:'Alice private'}}),revision:2}],['bob',{state:JSON.stringify({profile:{name:'Bob private'}}),revision:4}]]);
 let dbCalls=0;
 const db={prepare(sql){dbCalls++;return {bind(uid){return {async first(){assert.match(sql,/WHERE user_id=\?/);return stored.get(uid)||null}}}}}};
 const call=(path,user,method='GET',expected=user)=>worker.fetch(new Request(root+path,{method,headers:{...(user?{'oai-authenticated-user-id':user}:{}),...(expected?{'x-careerpilot-workspace':expected}:{})}}),{DB:db});
 for(const route of ['/api/state','/api/integrations','/api/background/run','/api/background/scheduled-run','/api/resumes/c9f66167-720c-4bc6-9ffc-522f2afdc3f0']){
  assert.equal((await call(route,null)).status,401);
  assert.equal((await call(route,null,'POST')).status,401);
 }
 assert.equal(dbCalls,0);
 const alice=await (await call('/api/state','alice')).json(),bob=await (await call('/api/state','bob')).json(),newUser=await (await call('/api/state','new')).json();
 assert.equal(alice.state.profile.name,'Alice private');assert.equal(bob.state.profile.name,'Bob private');
 assert.deepEqual(newUser.state,{});assert.equal(newUser.revision,0);assert.equal(newUser.user.id,'new');
 const before=dbCalls;
 assert.equal((await call('/api/state','bob','PUT','alice')).status,409);
 assert.equal((await call('/api/state','bob','DELETE','alice')).status,409);
 assert.equal((await call('/api/background/run','bob','POST','alice')).status,409);
 assert.equal((await call('/api/state','bob','PUT',null)).status,409);
 assert.equal(dbCalls,before);
});

test('ATS estimates are deterministic, bounded, and distinguish relevant from unrelated resumes',async()=>{
 const {analyzeATS}=await import('../ui/ats.js');
 const jd='Data Engineer\nRequired qualifications\nPython, SQL, BigQuery, ETL and data pipelines. At least 2+ years of experience.\nPreferred qualifications\nAirflow, Docker.';
 const r='Data Engineer\nSummary\n2 years of professional experience in data engineering and building reliable data pipelines with SQL Python BigQuery ETL. Created maintained and validated financial datasets in production.\nExperience\nImplemented data pipelines and SQL transformations with BigQuery and Airflow.\nSkills\nPython, SQL, BigQuery, ETL, Docker, Apache Airflow.\nEducation\nBTech Computer Science\nqa@example.test';
 const good=analyzeATS(jd,r), weak=analyzeATS(jd,'Experienced retail assistant and customer service professional handling product enquiries, store inventory, cash payments and resolving customer concerns. Worked with sales teams and trained new colleagues.');
 assert.ok(good.score>=85,JSON.stringify(good));
 assert.ok(weak.score<40,JSON.stringify(weak));
 assert.deepEqual(good,analyzeATS(jd,r));
 assert.ok(good.score>=0&&good.score<=100);
 assert.equal(good.sections.reduce((n,x)=>n+x.max,0),100);
 assert.equal(good.sections.reduce((n,x)=>n+x.points,0),good.score);
 assert.ok(good.matched.some(x=>x.label==='Docker'&&x.priority==='Preferred'));
 assert.equal(good.minimum,2);assert.equal(good.candidate,2);
 assert.ok(weak.missing.some(x=>x.label==='Python'));
 assert.throws(()=>analyzeATS(jd,'  '),/readable resume/i);
 assert.throws(()=>analyzeATS('short',r),/job description/i);
});
test('ATS aliases match accurately, avoid Java/JavaScript substring matching, and handle absent experience',async()=>{
 const {analyzeATS}=await import('../ui/ats.js');
 const jd='Software Developer\nRequired skills\nJava, JavaScript, PostgreSQL, REST APIs, .NET.\nPreferred qualifications\nDocker.';
 const r='Software developer with professional experience delivering reliable web applications with JS, Postgres, RESTful APIs and dotnet.\nSkills\nJavaScript, Docker, PostgreSQL and system integration.';
 const result=analyzeATS(jd,r);
 assert.ok(result.matched.some(x=>x.label==='JavaScript'));
 assert.ok(result.matched.some(x=>x.label==='PostgreSQL'));
 assert.ok(result.matched.some(x=>x.label==='.NET'));
 assert.ok(result.matched.some(x=>x.label==='REST API'));
 assert.ok(result.missing.some(x=>x.label==='Java'));
 assert.equal(result.minimum,null);
 assert.equal(result.sections.find(x=>x.label==='Experience evidence').max,0);
 assert.equal(result.sections.reduce((n,x)=>n+x.max,0),100);
 assert.equal(result.keywords.find(x=>x.label==='javascript').matched,true);
 const fallback=analyzeATS('Warehouse team member\nCheck shipments, organize shelves, package parcels accurately and manage incoming deliveries.','Warehouse associate who checks incoming deliveries, organizes shelves, handles parcels and shipment documentation in a timely and accurate manner.');
 assert.equal(fallback.sections.reduce((n,x)=>n+x.max,0),100);
 assert.ok(fallback.score>0&&fallback.score<=100);
});
test('ATS checker renders inputs and result, serves the local scoring module, and escapes submitted text',async()=>{
 const {readFile}=await import('node:fs/promises');const vm=await import('node:vm');
 const {eligibility,experienceRequirement}=await import('../ui/eligibility.js');
 const {analyzeATS}=await import('../ui/ats.js');
 const code=(await readFile('ui/app.js','utf8')).replace(/^import .+;\n/gm,'').split('load().then(()=>')[0];
 const element={addEventListener(){}};const ctx=vm.createContext({document:{querySelector:()=>element},setInterval:()=>0,setTimeout:()=>0,clearTimeout(){},structuredClone,URL,crypto,eligibility,experienceRequirement,analyzeATS});
 vm.runInContext(code,ctx);
 const html=vm.runInContext('atsDraft.jd="<img src=x onerror=alert(1)>";atsChecker()',ctx);
 assert.match(html,/ATS checker/);assert.match(html,/Analyze resume/);assert.match(html,/PDF, DOCX or TXT/);assert.match(html,/&lt;img src=x/);assert.doesNotMatch(html,/<img src=x/);
 const result=analyzeATS('Backend developer with Java Spring Boot and REST API experience','Java Backend developer with experience designing Spring Boot REST APIs and production web applications. Skills: Java.');
 const output=vm.runInContext('atsResults('+JSON.stringify(result)+')',ctx);
 assert.match(output,/Estimated ATS match/);assert.match(output,/Matched skills/);assert.match(output,/Missing job keywords/);assert.match(output,/Recommended improvements/);
 const script=await worker.fetch(new Request(root+'/ats.js'),env);
 assert.equal(script.status,200);assert.match(await script.text(),/export \{analyzeATS\}/);
});
