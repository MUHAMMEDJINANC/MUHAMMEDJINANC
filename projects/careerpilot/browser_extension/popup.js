import {fields,cleanKit,allowedForFill,fillContactFields,matchesKitPage} from './policy.js';
const $=id=>document.getElementById(id);
let current=null,active=null,batch=null,batchBusy=false;
const say=s=>{$('status').textContent=s};
async function persist(){if(current)await chrome.storage.session.set({kit:current})}
function fieldInput(key,label){
 const wrap=document.createElement('div');wrap.className='field';const l=document.createElement('label');l.textContent=label;l.htmlFor='name-'+key;
 const row=document.createElement('div'),input=document.createElement('input');input.id=l.htmlFor;input.value=current.candidate[key]||'';input.maxLength=500;input.addEventListener('input',()=>{current.candidate[key]=input.value;persist().catch(()=>say('Session save unavailable.'))});
 const b=document.createElement('button');b.className='secondary';b.textContent='Copy';b.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(input.value);say(label+' copied. Paste it into the portal manually.')}catch{input.select();say('Select and copy the field manually.')}});
 row.append(input,b);wrap.append(l,row);return wrap
}
const activeBatch=()=>batch&&['running','paused'].includes(batch.status);
function renderBatch(){
 $('batch').hidden=!batch;
 $('import').hidden=!!activeBatch();$('clear').hidden=!!activeBatch();
 if(!batch)return;
 $('batch-progress').textContent=(batch.status==='complete'?'Completed':batch.status==='cancelled'?'Stopped':batch.status==='paused'?'Paused':'In progress')+' · '+batch.index+' of '+batch.entries.length+' processed'+(activeBatch()?' · Current: '+batch.entries[batch.index].kit.job.title:'');
 $('batch-bar').max=batch.entries.length;$('batch-bar').value=batch.index;
 $('batch-reason').textContent=batch.reason||'';
 $('batch-actions').hidden=!activeBatch();
 $('batch-resume').hidden=batch.status!=='paused';$('batch-pause').hidden=batch.status==='paused';
 for(const x of $('batch-actions').querySelectorAll('button'))x.disabled=batchBusy;
}
async function reloadSession(){
 const stored=await chrome.storage.session.get(['kit','applicationBatch']);batch=stored.applicationBatch||null;current=stored.kit?cleanKit(stored.kit):null;render();
}
async function batchAction(action,reason=''){
 if(!activeBatch()||batchBusy)return;
 batchBusy=true;renderBatch();
 try{
  const response=await chrome.runtime.sendMessage({channel:'careerpilot-batch-popup-v1',action,reason,tabId:active?.id??null,jobId:batch.entries[batch.index].jobId});
  if(!response?.ok)throw Error(response?.error||'Unable to update the batch.');
  await reloadSession();say(action==='submitted'?'Submission recorded as confirmed by you. Next job prepared if available.':action==='pause'?'Paused. Resolve verification or missing answers on the employer site.':'Batch updated.');
 }catch(e){say(e.message||'Batch update failed.')}finally{batchBusy=false;renderBatch()}
}
$('batch-submit').onclick=()=>{if(activeBatch()&&confirm('Confirm the employer accepted your application for '+batch.entries[batch.index].kit.job.title+'? The next job will open.'))batchAction('submitted')};
$('batch-pause').onclick=()=>{const reason=prompt('What needs attention? Do not include passwords or verification codes.','Verification, resume attachment or additional question');if(reason!==null)batchAction('pause',reason)};
$('batch-resume').onclick=()=>batchAction('resume');
$('batch-skip').onclick=()=>{if(confirm('Skip this application and open the next?'))batchAction('skipped','Skipped by you.')};
$('batch-fail').onclick=()=>{const reason=prompt('Why did the application fail? Do not include personal identifiers or codes.','Application unavailable');if(reason!==null)batchAction('failed',reason)};
$('batch-stop').onclick=()=>{if(confirm('Stop this batch? Confirmed outcomes will still be available to sync.'))batchAction('cancel')};
$('batch-sync').onclick=()=>chrome.tabs.create({url:'https://careerpilot-job-workspace.arcaneledge1024.chatgpt.site/'});
function render(){
 renderBatch();
 $('review').hidden=!current;$('fill').hidden=!current;
 if(!current)return;
 $('job-title').textContent=current.job.title||'Application kit';
 $('job-company').textContent=current.job.company||'Candidate details';
 $('open-job').disabled=!current.job.url;
 $('resume').textContent=current.resumeName?'Selected resume: '+current.resumeName+' — attach manually.':'Attach your resume manually.';
 $('fields').replaceChildren(...fields.map(([k,l])=>fieldInput(k,l)));
 $('screening').hidden=!current.answers?.length;
 $('answers').replaceChildren(...(current.answers||[]).map(({question,answer})=>{const wrap=document.createElement('div');wrap.className='field';const l=document.createElement('label');l.textContent=question;const v=document.createElement('p');v.textContent=answer;const b=document.createElement('button');b.className='secondary';b.textContent='Copy answer';b.onclick=async()=>{try{await navigator.clipboard.writeText(answer);say('Answer copied for manual review.')}catch{say('Copy the answer text manually.')}};wrap.append(l,v,b);return wrap}));

 $('site').textContent=active?.url?new URL(active.url).hostname:'No accessible active tab';
 const allowed=!!active?.url&&matchesKitPage(active.url,current.job.url);
 $('allowed').hidden=!allowed;$('consent').checked=false;$('prefill').disabled=true;
 $('policy').textContent=allowed?'Only fill when the employer has authorized this, on the exact application page.':'Manual copy/paste only on job portals or unmatched application pages. No page interaction is performed.';
}
async function load(raw){try{if(raw.length>25000)throw Error('Application kit is too large.');current=cleanKit(JSON.parse(raw));await persist();$('kit').value='';render();say('Kit loaded. Review all fields.')}catch(e){say(e.message)}}
$('load').onclick=()=>load($('kit').value);
$('file').onchange=async e=>{const f=e.target.files[0];if(f&&f.size<=25000)await load(await f.text());else if(f)say('File is too large.');e.target.value=''};
$('clear').onclick=async()=>{current=null;await chrome.storage.session.remove('kit');render();say('Kit cleared from the browser session.')};
$('open-job').onclick=()=>{if(activeBatch())batchAction('open');else if(current?.job.url)chrome.tabs.create({url:current.job.url})};
$('consent').onchange=()=>{$('prefill').disabled=!$('consent').checked};
$('prefill').onclick=async()=>{
 if(!current||!$('consent').checked)return;
 $('prefill').disabled=true;
 try{
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if(!tab?.id||!active?.url||!matchesKitPage(tab.url,current.job.url)||new URL(tab.url).origin!==new URL(active.url).origin)throw Error('Current page is not the approved employer form.');
  const result=await chrome.scripting.executeScript({target:{tabId:tab.id},func:fillContactFields,args:[current.candidate,new URL(tab.url).origin]});
  const n=result?.[0]?.result?.filled||0;
 if(activeBatch()&&/verification may be present/i.test(result?.[0]?.result?.reason||'')){await batchAction('pause','Verification detected. Complete it directly on the employer site.');return}
  say(n?'Filled '+n+' visible, empty contact fields. Review all details before you submit.':result?.[0]?.result?.reason||'No supported empty contact fields found. Use the copy buttons.');
 }catch(e){say(e.message||'Unable to fill this page. Use manual copy/paste.')}finally{$('consent').checked=false}
};
(async()=>{try{[active]=await chrome.tabs.query({active:true,currentWindow:true});await reloadSession()}catch(e){say('Browser session unavailable. Import a kit manually.')}})();
