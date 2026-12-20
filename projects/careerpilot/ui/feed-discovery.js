// Browser fallback for public, credential-free employer APIs.
const channel='careerpilot-public-feed-v1';
const extensionOrigin='https://careerpilot-job-workspace.arcaneledge1024.chatgpt.site';
export const retryableFeedError=e=>/Provider could not be reached|Provider timed out/i.test(e||'');
function requestExtension(type,feed,timeout){
  if(location.origin!==extensionOrigin||window!==window.top)return Promise.reject(Error('Open CareerPilot in the desktop Chrome tab.'));
  return new Promise((resolve,reject)=>{
    const id=crypto.randomUUID();
    const finish=()=>{clearTimeout(timer);window.removeEventListener('message',onMessage)};
    function onMessage(e){
      const m=e.data;
      if(e.source!==window||e.origin!==extensionOrigin||m?.channel!==channel||m.direction!=='response'||m.id!==id)return;
      finish();m.ok?resolve(m):reject(Error(String(m.error||'Browser extension unavailable.')));
    }
    const timer=setTimeout(()=>{finish();reject(Error('CareerPilot extension did not respond.'))},timeout);
    window.addEventListener('message',onMessage);
    window.postMessage({channel,direction:'request',id,type,feed},extensionOrigin);
  });
}
export async function extensionAvailable(){
  try{return ['1.1.0','1.2.0','1.3.0'].includes((await requestExtension('ping',undefined,900)).version)}catch{return false}
}
export async function scanPublicFeed(source,useExtension){
  const feed={id:source.id,company:source.company,provider:source.provider,board:source.board,enabled:source.enabled};
  const {readFeed,validateFeed}=await import('/public-feed-client.js');
  if(!validateFeed(feed)||!feed.enabled)throw Error('Invalid public feed.');
  if(useExtension)return (await requestExtension('read',feed,21000)).result;
  return readFeed(feed,(url,options)=>fetch(url,{...options,credentials:'omit',referrerPolicy:'no-referrer',mode:'cors'}));
}

export async function sendApplicationKit(kit){
 if(JSON.stringify(kit).length>25000)throw Error('Application kit is too large.');
 const pong=await requestExtension('ping',undefined,900);
 if(!['1.2.0','1.3.0'].includes(pong.version))throw Error('Update the CareerPilot assistant to v1.3.0.');
 return requestExtension('store-kit',kit,2500);
}

export async function startApplicationBatch(batch){
 const pong=await requestExtension('ping',undefined,1100);
 if(pong.version!=='1.3.0')throw Error('Update the CareerPilot Chrome assistant to v1.3.0.');
 return (await requestExtension('start-batch',batch,8000)).batch;
}
export async function getApplicationBatch(owner){return (await requestExtension('batch-status',{owner},1800)).batch}
export async function acknowledgeApplicationBatch(owner,id,eventIds){return (await requestExtension('batch-ack',{owner,id,eventIds},2000)).batch}
