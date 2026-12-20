// Public feed GET only. The bridge may be called from this one CareerPilot site.
// Explicitly transferred reviewed kits are stored only in session storage. No form actions or portal credentials.
import {readFeed,validateFeed} from './public-reader.js';
import {cleanKit} from './policy.js';
import {createBatchController} from './batch.js';
const batchController=createBatchController(chrome.storage?.session,chrome.tabs);
const origin='https://careerpilot-job-workspace.arcaneledge1024.chatgpt.site';
const recent=new Map();let active=0;
chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
  const reply=p=>{p.then(value=>sendResponse({ok:true,batch:value}),e=>sendResponse({ok:false,error:String(e.message||'Batch operation failed.').slice(0,300)}));return true};
  if(message?.channel==='careerpilot-batch-popup-v1'&&sender.id===chrome.runtime.id&&sender.url===chrome.runtime.getURL('popup.html'))
    return reply(batchController.action(message.action,message.reason,message.tabId,message.jobId));
  let allowed=false;try{allowed=sender.frameId===0&&new URL(sender.url).origin===origin}catch{}
  if(!allowed||message?.channel!=='careerpilot-public-feed-v1')return false;
  if(message.type==='ping'){sendResponse({ok:true,version:'1.3.0'});return false}
  if(message.type==='start-batch')return reply(batchController.start(message.payload));
  if(message.type==='batch-status')return reply(batchController.status(message.payload?.owner));
  if(message.type==='batch-ack')return reply(batchController.ack(message.payload?.owner,message.payload?.id,message.payload?.eventIds));
  if(message.type==='store-kit'){
    try{
      if(JSON.stringify(message.kit).length>25000)throw Error('Kit too large.');
      const kit=cleanKit(message.kit);
      chrome.storage.session.get('applicationBatch').then(({applicationBatch:b})=>{if(b&&['running','paused'].includes(b.status))throw Error('Finish or stop the active batch first.');return chrome.storage.session.set({kit})}).then(()=>sendResponse({ok:true}),e=>sendResponse({ok:false,error:String(e.message||'Session storage unavailable.')}));
      return true;
    }catch(e){sendResponse({ok:false,error:String(e.message||'Invalid kit.').slice(0,250)});return false}
  }
  const f=message.feed;
  if(message.type!=='read'||!validateFeed(f)||!f.enabled){sendResponse({ok:false,error:'Invalid public feed request.'});return false}
  const key=f.provider+':'+f.board.toLowerCase(),stamp=Date.now();
  for(const [k,t] of recent)if(stamp-t>=60000)recent.delete(k);
  if(recent.has(key)||recent.size>=12||active>=3){sendResponse({ok:false,error:'Browser feed was scanned recently or is busy. Wait one minute.'});return false}
  recent.set(key,stamp);active++;
  readFeed({id:f.id,company:f.company,provider:f.provider,board:f.board,enabled:true})
    .then(result=>sendResponse({ok:true,result}),e=>sendResponse({ok:false,error:String(e.message||'Public API unavailable').slice(0,250)}))
    .finally(()=>active--);
  return true;
});
