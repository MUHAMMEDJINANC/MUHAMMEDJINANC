// User-controlled, sequential application preparation. No form submission or CAPTCHA solving.
import {cleanKit,safeHttps,matchesKitPage} from './policy.js';
const UUID=/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const hosts=new Set(['job-boards.greenhouse.io','job-boards.eu.greenhouse.io','boards.greenhouse.io','boards.eu.greenhouse.io','jobs.lever.co','jobs.eu.lever.co','jobs.ashbyhq.com']);
export function supportedJobURL(url){
 try{const u=new URL(url);return !!safeHttps(url)&&hosts.has(u.hostname)&&u.pathname.split('/').filter(Boolean).length>=2&&!/(?:^|\/)(?:login|signin|auth)(?:\/|$)/i.test(u.pathname)}catch{return false}
}
export function cleanBatch(input){
 if(!input||!UUID.test(input.id)||typeof input.owner!=='string'||!input.owner||input.owner.length>250||!Array.isArray(input.entries)||!input.entries.length||input.entries.length>30||JSON.stringify(input).length>600000)throw Error('Choose 1–30 eligible jobs from your workspace.');
 const entries=[],ids=new Set(),urls=new Set();
 for(const item of input.entries){
  if(!UUID.test(item?.jobId))throw Error('Invalid saved job identifier.');
  const kit=cleanKit(item.kit);
  if(!supportedJobURL(kit.job.url)||!kit.candidate.firstName||!kit.candidate.email)throw Error('A supported application URL, reviewed first name and email are required.');
  const canonical=new URL(kit.job.url);canonical.hash='';for(const k of [...canonical.searchParams.keys()])if(k.startsWith('utm_')||['source','ref','referrer','gh_src'].includes(k))canonical.searchParams.delete(k);
  const key=canonical.href.replace(/\/$/,'');
  if(ids.has(item.jobId)||urls.has(key))continue;
  ids.add(item.jobId);urls.add(key);entries.push({jobId:item.jobId,kit});
 }
 return {id:input.id,owner:input.owner,entries,index:0,status:'running',results:[],tabId:null,reason:'',startedAt:new Date().toISOString()};
}
function stateView(batch){
 if(!batch)return null;
 return {id:batch.id,status:batch.status,total:batch.entries.length,index:batch.index,reason:batch.reason||'',results:batch.results.map(({eventId,jobId,url,outcome,reason,at})=>({eventId,jobId,url,outcome,reason,at})),current:batch.entries[batch.index]?{jobId:batch.entries[batch.index].jobId,title:batch.entries[batch.index].kit.job.title,company:batch.entries[batch.index].kit.job.company}:null};
}
function result(batch,outcome,reason=''){
 const item=batch.entries[batch.index];if(!item)throw Error('No active batch job.');
 const entry={eventId:crypto.randomUUID(),jobId:item.jobId,url:item.kit.job.url,outcome,reason:String(reason||'').trim().slice(0,250),at:new Date().toISOString()};
 batch.results=batch.results.filter(r=>r.jobId!==item.jobId);batch.results.push(entry);
}
export function createBatchController(session,tabs){
 let serial=Promise.resolve();
 const execute=fn=>{const next=serial.then(fn,fn);serial=next.catch(()=>{});return next};
 const load=async()=> (await session.get('applicationBatch')).applicationBatch||null;
 const save=async batch=>session.set({applicationBatch:batch});
 async function openCurrent(batch,reuseTab=false){
  const item=batch.entries[batch.index];if(!item){batch.status='complete';await save(batch);await session.remove('kit');return}
  batch.status='running';batch.reason='';await session.set({applicationBatch:batch,kit:item.kit});
  try{
   let tab=null;
   // Reuse only the dedicated batch tab when the popup was invoked in that tab.
   if(reuseTab&&batch.tabId!==null)try{tab=await tabs.update(batch.tabId,{url:item.kit.job.url,active:true})}catch{}
   if(!tab)tab=await tabs.create({url:item.kit.job.url,active:true});
   batch.tabId=tab.id;await save(batch);
  }catch{batch.status='paused';batch.reason='Could not open the application page. Open it manually or retry.';await save(batch)}
 }
 return {
  start(input){return execute(async()=>{const previous=await load();if(previous&&(previous.status==='running'||previous.status==='paused'||previous.results.length))throw Error('Finish or cancel the current batch and synchronize its results before starting another.');const batch=cleanBatch(input);await openCurrent(batch);return stateView(batch)})},
  status(owner){return execute(async()=>{const batch=await load();if(!batch)return null;if(batch.owner!==owner)throw Error('This browser has a batch from another workspace. Return to that workspace to sync its results.');return stateView(batch)})},
  ack(owner,id,eventIds){return execute(async()=>{const batch=await load();if(!batch||batch.owner!==owner||batch.id!==id||!Array.isArray(eventIds)||eventIds.length>30)throw Error('Batch changed. Refresh its status.');const ids=new Set(eventIds.filter(x=>UUID.test(x)));batch.results=batch.results.filter(r=>!ids.has(r.eventId));await save(batch);return stateView(batch)})},
  action(action,reason='',tabId=null,expectedJobId=''){return execute(async()=>{
   const batch=await load();if(!batch)throw Error('No application batch.');
   if(!['running','paused'].includes(batch.status))throw Error('This batch has ended.');
   if(batch.entries[batch.index]?.jobId!==expectedJobId)throw Error('Batch advanced. Reopen the assistant before choosing a result.');
   if(action==='cancel'){batch.status='cancelled';batch.reason='Stopped by you.';await save(batch);await session.remove('kit');return stateView(batch)}
   if(action==='pause'){result(batch,'verification',reason||'Verification or additional information required.');batch.status='paused';batch.reason=reason||'Verification or additional information required.';await save(batch);return stateView(batch)}
   if(action==='open'){await openCurrent(batch,false);return stateView(batch)}
   if(action==='resume'){batch.status='running';batch.reason='';await save(batch);return stateView(batch)}
   if(!['submitted','skipped','failed'].includes(action))throw Error('Unknown batch action.');
   // An explicit user report only; never infer or send a live application.
   result(batch,action,reason);batch.index++;
   await openCurrent(batch,tabId!==null&&batch.tabId===tabId);
   return stateView(batch);
  })}
 };
}
