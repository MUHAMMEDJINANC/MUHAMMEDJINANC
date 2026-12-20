// Read-only public employer feeds. Only these fixed HTTPS API hosts are used.
// No account credentials, cookies, resume details or application requests are sent.
const FEED_PROVIDERS=['Greenhouse','Lever','Lever EU','Ashby'];
const BOARD_PATTERN=/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const validateFeed=f=>f&&/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(f.id)&&FEED_PROVIDERS.includes(f.provider)&&typeof f.board==='string'&&BOARD_PATTERN.test(f.board)&&typeof f.company==='string'&&f.company.length<=120&&f.company.trim().length>0&&typeof f.enabled==='boolean';
function feedURL(f){
  const board=encodeURIComponent(f.board);
  if(f.provider==='Greenhouse')return 'https://boards-api.greenhouse.io/v1/boards/'+board+'/jobs?content=true';
  if(f.provider==='Lever')return 'https://api.lever.co/v0/postings/'+board+'?mode=json';
  if(f.provider==='Lever EU')return 'https://api.eu.lever.co/v0/postings/'+board+'?mode=json';
  if(f.provider==='Ashby')return 'https://api.ashbyhq.com/posting-api/job-board/'+board;
  throw new Error('Unsupported provider');
}
const feedText=(value,max=7000)=>String(value??'').replace(/&(?:amp|lt|gt|quot|apos|nbsp|#39|#x27);/g,x=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&nbsp;':' ','&#39;':"'",'&#x27;':"'"})[x]).replace(/<\/?(?:p|div|li|br|h[1-6]|ul|ol)[^>]*>/gi,'\n').replace(/<[^>]{0,500}>/g,' ').replace(/\r/g,'').replace(/[^\S\n]+/g,' ').replace(/\n{3,}/g,'\n\n').trim().slice(0,max);
function publicHttps(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&u.href.length<=2048?u.href:''}catch{return ''}}
function feedMode(value,isRemote,location=''){const text=String(value??'');if(isRemote===true||/remote/i.test(text))return 'Remote';if(/hybrid/i.test(text))return 'Hybrid';if(/on.?site|in.?office/i.test(text))return 'Onsite';if(/\bremote\b/i.test(location))return 'Remote';return 'Any'}
function normalizeFeed(provider,payload,f){
  let arr=provider.startsWith('Lever')?payload:payload?.jobs;
  if(!Array.isArray(arr))throw new Error('Unexpected feed format');
  const results=[];
  for(const j of arr.slice(0,350)){
    if(!j||typeof j!=='object'||(provider==='Ashby'&&j.isListed===false)||(provider==='Greenhouse'&&Object.hasOwn(j,'internal_job_id')&&j.internal_job_id===null))continue;
    let title,loc,description,link,external,workMode,postedAt;
    if(provider==='Greenhouse'){
      title=j.title;loc=j.location?.name;description=j.content;link=j.absolute_url;external=j.id;workMode=feedMode('',false,loc);postedAt=j.first_published||j.updated_at;
    }else if(provider.startsWith('Lever')){
      title=j.text;loc=j.categories?.location||j.categories?.allLocations?.join(', ');description=[j.descriptionPlain||j.description,...(Array.isArray(j.lists)?j.lists.slice(0,12).map(l=>[l.text,l.content].filter(Boolean).join('\n')):[]),j.additionalPlain||j.additional].filter(Boolean).join('\n\n');link=j.applyUrl||j.hostedUrl;external=j.id;workMode=feedMode(j.workplaceType,false,loc);postedAt='';
    }else{
      title=j.title;loc=[j.location,...(Array.isArray(j.secondaryLocations)?j.secondaryLocations.slice(0,5).map(x=>x?.location):[])].filter(Boolean).join(', ');description=j.descriptionPlain||j.descriptionHtml;link=j.applyUrl||j.jobUrl;external=j.id||j.jobUrl;workMode=feedMode(j.workplaceType,j.isRemote,loc);postedAt=j.publishedAt;
    }
    const url=publicHttps(link),name=feedText(title,120);if(!name||!url)continue;
    results.push({title:name,company:f.company,location:feedText(loc,500),workMode,description:feedText(description),url,sourceKey:provider+':'+f.board+':'+String(external??url).slice(0,240),portal:provider,sourceId:f.id,postedAt:typeof postedAt==='string'?postedAt.slice(0,50):'',skills:'',minExperience:'',email:''});
  }
  return {jobs:results,total:arr.length,truncated:arr.length>350};
}
async function readFeed(f,fetcher=fetch){
  let response;const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),18000);
  try{
    response=await fetcher(feedURL(f),{method:'GET',headers:{Accept:'application/json'},redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
    if(response.status===429)throw new Error('Provider rate limit reached. Wait before scanning again.');
    if(response.status===404)throw new Error('Job board not found. Check the board name or hosted careers URL.');
    if(!response.ok)throw new Error('Provider returned HTTP '+response.status+'. Try again later.');
    const max=10*1024*1024;
    if(Number(response.headers.get('content-length'))>max)throw new Error('Feed is too large. Choose a smaller employer feed.');
    const reader=response.body.getReader();const decoder=new TextDecoder();let size=0,body='';
    for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw new Error('Feed is too large. Choose a smaller employer feed.')}body+=decoder.decode(value,{stream:true})}
    body+=decoder.decode();
    return normalizeFeed(f.provider,JSON.parse(body),f);
  }catch(e){if(e.name==='AbortError')throw new Error('Provider timed out. Try again later.');if(e instanceof SyntaxError)throw new Error('Provider returned invalid feed data.');if(e instanceof TypeError)throw new Error('Provider could not be reached. Try again later.');throw e}
  finally{clearTimeout(timeout)}
}
async function discoverRoute(req,env,uid){
  let body;try{const raw=await req.text();if(raw.length>2048)return json({detail:'Invalid scan request'},400);body=JSON.parse(raw)}catch{return json({detail:'Invalid scan request'},400)}
  if(!UUID.test(body?.sourceId||''))return json({detail:'Invalid job source'},400);
  const row=await env.DB.prepare('SELECT state FROM workspaces WHERE user_id=?').bind(uid).first();
  const saved=row?JSON.parse(row.state):{},f=(saved.sources||[]).find(x=>x.id===body.sourceId);
  if(!validateFeed(f)||!f.enabled)return json({detail:'Save and enable the employer feed before scanning.'},404);
  const stamp=Date.now();
  // Persistently throttle each authorized account and source, not just a browser timer.
  const result=await env.DB.prepare('INSERT INTO feed_runs(user_id,source_id,last_attempt) VALUES (?,?,?) ON CONFLICT(user_id,source_id) DO UPDATE SET last_attempt=excluded.last_attempt WHERE feed_runs.last_attempt <= ?').bind(uid,f.id,stamp,stamp-60000).run();
  if(!result.meta.changes)return json({detail:'This feed was scanned recently. Wait at least one minute.'},429);
  try{return json(await readFeed(f))}catch(e){return json({detail:e?.message||'Unable to discover jobs from this feed.'},502)}
}
