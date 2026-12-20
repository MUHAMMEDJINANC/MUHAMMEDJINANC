// Only installed on the exact CareerPilot origin. Relay selected public feed identifiers.
const cpOrigin='https://careerpilot-job-workspace.arcaneledge1024.chatgpt.site';
const cpChannel='careerpilot-public-feed-v1';
window.addEventListener('message',async event=>{
  const m=event.data;
  if(window!==window.top||event.source!==window||event.origin!==cpOrigin||m?.channel!==cpChannel||m.direction!=='request'||typeof m.id!=='string'||!/^[a-f\d-]{36}$/i.test(m.id)||!['ping','read','store-kit','start-batch','batch-status','batch-ack'].includes(m.type))return;
  let out;
  try{out=await chrome.runtime.sendMessage({channel:cpChannel,type:m.type,feed:m.type==='read'?m.feed:undefined,kit:m.type==='store-kit'?m.feed:undefined,payload:['start-batch','batch-status','batch-ack'].includes(m.type)?m.feed:undefined})}
  catch{out={ok:false,error:'CareerPilot extension unavailable. Reload or update the extension.'}}
  window.postMessage({channel:cpChannel,direction:'response',id:m.id,...out},cpOrigin);
});
