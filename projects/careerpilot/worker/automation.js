// Server-side discovery. The same matching rules as the review workspace.
const aSplit=s=>String(s||'').split(/[,\n;]/).map(x=>x.trim()).filter(Boolean);
const aTerms=s=>new Set((String(s).toLowerCase().match(/[a-z0-9][a-z0-9+#.\-]{1,}/g)||[]).map(t=>t.replace(/[.-]+$/,'')));
const aOverlap=(a,b)=>a.length?a.filter(x=>b.has(x)).length/a.length:0;
const aSkills=['Java','Python','JavaScript','TypeScript','React','Angular','Node.js','Spring Boot','FastAPI','SQL','MySQL','PostgreSQL','BigQuery','GCP','AWS','Azure','Docker','Kubernetes','Playwright','Testsigma','Selenium','ETL','Spark','Snowflake','Databricks','Git','GitHub','HTML','CSS','REST APIs','C++','C#','.NET','Linux','Machine Learning','RAG','LangChain','TensorFlow','PyTorch','Pandas','NumPy','Excel','Power BI','Tableau','Redis','Kafka','Data Engineering','Agile','Jira'];
const aBoundary=(text,s)=>(' '+String(text).toLowerCase().replace(/[^a-z0-9+#.]+/g,' ')+' ').includes(' '+s.toLowerCase().replace(/[^a-z0-9+#.]+/g,' ')+' ');
function aBest(s,j){
 const p=s.profile, wanted=aSplit(j.skills), req=wanted.length?wanted:aSkills.filter(x=>aBoundary(j.description,x));
 let best=0;
 for(const r of s.resumes){
  const text=r.text||'',rs=[...new Set([...(r.skills||[]),...aSplit(p.skills)])];
  const matched=req.filter(x=>rs.some(v=>v.toLowerCase()===x.toLowerCase())||aBoundary(text,x));
  const terms=[...aTerms(j.title)],desc=[...aTerms(j.description)].filter(x=>x.length>3);
  const ex=experienceRequirement(j)||0,experience=p.experience===''?0:Math.min(1,(Number(p.experience)||0)/Math.max(ex,1));
  const loc=(!p.locations||!j.location||aSplit(p.locations).some(l=>j.location.toLowerCase().includes(l.toLowerCase()))||j.workMode==='Remote')&&(p.workMode==='Any'||!j.workMode||j.workMode===p.workMode)?1:0;
  const parts=[req.length?matched.length/req.length:aOverlap(terms,aTerms(text)),aOverlap(terms,aTerms(aSplit(p.titles).join(' ')+' '+text.slice(0,1300))),ex?experience:1,aOverlap(desc,aTerms(text+' '+p.skills)),loc];
  best=Math.max(best,Math.round(parts.reduce((sum,v,i)=>sum+v*p.weights[i],0)));
 }
 return best;
}
function aExcluded(s,j){return aSplit(s.profile.excludedCompanies).some(x=>j.company.toLowerCase().includes(x.toLowerCase()))||aSplit(s.profile.excludedKeywords).some(x=>(j.title+' '+j.description).toLowerCase().includes(x.toLowerCase()))}
function aEligible(s,j,score){const roles=aSplit(s.profile.titles);return s.resumes.length>0&&eligibility(j,s.profile).level!=='blocked'&&!aExcluded(s,j)&&!!publicHttps(j.url)&&score>=s.profile.threshold&&(!roles.length||roles.some(r=>{const list=[...aTerms(r)].filter(x=>!['senior','junior','lead','staff','principal','associate','intern'].includes(x));return !list.length||aOverlap(list,aTerms(j.title))>=.5}))}
function aCanonical(value){try{const u=new URL(value);u.hash='';for(const k of [...u.searchParams.keys()])if(k.startsWith('utm_')||['source','ref','referrer','gh_src'].includes(k))u.searchParams.delete(k);return u.href.replace(/\/$/,'')}catch{return String(value)}}
function aDuplicate(jobs,j){return jobs.some(x=>(x.sourceKey&&j.sourceKey&&x.sourceKey===j.sourceKey)||(x.url&&j.url&&aCanonical(x.url)===aCanonical(j.url))||['title','company','location'].every(k=>String(x[k]||'').trim().toLowerCase()===String(j[k]||'').trim().toLowerCase()))}
function applyDiscovery(s,results,at){
 const a=s.automation,report={at,found:0,imported:0,queued:0,prepared:0,errors:0,mode:'server'},candidates=[];
 for(const {sourceId,result,error} of results){
  const f=s.sources.find(x=>x.id===sourceId);if(!f)continue;
  Object.assign(f,{lastScan:at,lastError:error||'',lastFound:result?.total??f.lastFound??0,lastImported:0,truncated:!!result?.truncated});
  if(error){report.errors++;continue}
  report.found+=result.total;
  for(const j of result.jobs){
   if(aExcluded(s,j)||aDuplicate(s.jobs,j))continue;
   const score=aBest(s,j),eligible=aEligible(s,j,score);
   if(a.matchOnly&&!eligible)continue;
   candidates.push({j,score,eligible});
  }
 }
 candidates.sort((x,y)=>y.score-x.score);
 let bytes=new TextEncoder().encode(JSON.stringify(s)).length;
 for(const {j,eligible} of candidates){
  if(report.imported>=a.maxImport||s.jobs.length>=500)break;
  if(aDuplicate(s.jobs,j))continue;
  const item={...j,id:crypto.randomUUID(),createdAt:at,status:eligible?'Matched':'Discovered'};
  if(a.autoQueue&&eligible){item.status='Queued for review';item.queuedAt=at}
  const n=new TextEncoder().encode(JSON.stringify(item)).length+2;
  if(bytes+n>1380000)break;
  s.jobs.unshift(item);report.imported++;bytes+=n;
  if(item.queuedAt)report.queued++;
  s.sources.find(f=>f.id===j.sourceId).lastImported++;
 }
 if(a.autoQueue)for(const j of s.jobs){if(report.queued>=a.maxImport)break;if(['Discovered','Matched'].includes(j.status)&&!j.skippedAt&&aEligible(s,j,aBest(s,j))){j.status='Queued for review';j.queuedAt=at;report.queued++}}
 if(a.autoQueue&&a.autoPrepare!==false)for(const j of s.jobs){if(report.prepared>=a.maxImport)break;if(j.status==='Queued for review'&&!j.skippedAt&&aEligible(s,j,aBest(s,j))&&eligibility(j,s.profile).level==='eligible'){j.status='Ready to apply';j.approvedAt=at;report.prepared++}}
 s.lastScan=report;
 s.events.unshift({id:crypto.randomUUID(),time:at,text:'Server discovery: '+report.found+' retrieved, '+report.imported+' saved, '+report.queued+' queued, '+report.prepared+' prepared, '+report.errors+' feed errors.'});s.events=s.events.slice(0,300);
 return report;
}
async function scanWorkspace(env,row,scheduled=false){
 const uid=row.user_id,s=JSON.parse(row.state),a=s.automation;
 if(!validate(s)||!a)return {skipped:'Workspace settings required'};
 if(scheduled&&a.backgroundEnabled!==true)return {skipped:'Background discovery is disabled'};
 if(a.matchOnly&&!s.resumes.length)return {skipped:'Upload a resume or change matching preferences'};
 const sources=(s.sources||[]).filter(f=>f.enabled);
 if(!sources.length)return {skipped:'Enable an employer feed'};
 const stamp=Date.now();
 if(scheduled&&stamp-(Date.parse(s.lastScan?.at)||0)<a.interval*60000)return {skipped:'Not yet due'};
 const lock=await env.DB.prepare('INSERT INTO discovery_locks(user_id,last_attempt) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET last_attempt=excluded.last_attempt WHERE discovery_locks.last_attempt <= ?').bind(uid,stamp,stamp-180000).run();
 if(!lock.meta.changes)return {skipped:'Discovery recently started; wait three minutes'};
 try{
  // Limit simultaneous upstream requests; bounded timeout and size in readFeed.
  const results=[];
  for(let i=0;i<sources.length;i+=3){
   results.push(...await Promise.all(sources.slice(i,i+3).map(async f=>{
    try{
     const throttled=await env.DB.prepare('INSERT INTO feed_runs(user_id,source_id,last_attempt) VALUES (?,?,?) ON CONFLICT(user_id,source_id) DO UPDATE SET last_attempt=excluded.last_attempt WHERE feed_runs.last_attempt <= ?').bind(uid,f.id,stamp,stamp-60000).run();
     if(!throttled.meta.changes)return {sourceId:f.id,error:'Feed was scanned recently'};
     return {sourceId:f.id,result:await readFeed(f)};
    }catch(e){return {sourceId:f.id,error:String(e.message||'Feed unavailable').slice(0,250)}}
   })))
  }
  const report=applyDiscovery(s,results,new Date().toISOString()),raw=JSON.stringify(s);
  if(!validate(s)||raw.length>1500000)return {skipped:'Workspace size or data validation limit'};
  const update=await env.DB.prepare('UPDATE workspaces SET state=?, revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND revision=?').bind(raw,uid,row.revision).run();
  if(!update.meta.changes)return {skipped:'Workspace changed during discovery; retry later'};
  return {report};
 }finally{await env.DB.prepare('DELETE FROM discovery_locks WHERE user_id=? AND last_attempt=?').bind(uid,stamp).run()}
}
async function serverDiscovery(req,env,uid){
 const row=await env.DB.prepare('SELECT user_id,state,revision FROM workspaces WHERE user_id=?').bind(uid).first();
 if(!row)return json({detail:'Save your workspace settings first'},400);
 const out=await scanWorkspace(env,row);
 return out.skipped?json({detail:out.skipped},409):json(out);
}
// Shared unattended scans are deliberately unavailable on the public Site.
