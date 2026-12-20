// Conservative, deterministic screening. Missing or ambiguous requirements require human review.
function normalizedLocation(value){
 return String(value||'').toLowerCase().replace(/bangalore/g,'bengaluru').replace(/gurgaon/g,'gurugram').replace(/[^a-z0-9]+/g,' ').trim();
}
function experienceRequirement(job){
 const explicit=job.minExperience;
 if(explicit!==undefined&&explicit!==null&&String(explicit).trim()!==''&&/^\d+(?:\.\d+)?$/.test(String(explicit))&&Number(explicit)<=40)return Number(explicit);
 const description=String(job.description||'').replace(/&(?:nbsp|#160);/gi,' ').replace(/<[^>]*>/g,' ');
 const lines=description.split(/\n+/);let preferred=false;const required=[];
 for(const line of lines){
  const l=line.trim();if(!l)continue;
  if(/^(?:preferred|desirable|nice to have|bonus|good to have)\b.{0,50}[:]?$/i.test(l)){preferred=true;continue}
  if(/^(?:minimum|required|essential|must.have)\b.{0,50}[:]?$/i.test(l)&&!/\d/.test(l)){preferred=false;continue}
  if(preferred||/\b(?:preferred|nice to have|a plus|desirable|bonus)\b/i.test(l))continue;
  const pattern=/\b(\d{1,2}(?:\.\d+)?)\s*(?:\+|[-–—]\s*\d{1,2}(?:\.\d+)?|or more)?\s*(?:years?|yrs?)\s*(?:['’]\s*)?(?:of\s+)?(?:(?:professional|relevant|hands-on|overall|commercial|industry|working|work|software development|backend|data engineering|technical|practical|customer-facing)\s+){0,3}(?:experience|in\s+(?:software|data|engineering|development|technology|backend|full.stack|frontend|a customer.facing|a similar|a related))/gi;
  for(const m of l.matchAll(pattern)){const n=Number(m[1]);if(n<=40)required.push(n)}
 }
 return required.length?Math.max(...required):null;
}
function eligibility(job,profile){
 const blocked=[],review=[],confirmed=[];
 const minimum=experienceRequirement(job),raw=String(profile.experience??'').trim(),experience=raw===''?NaN:Number(raw);
 if(!Number.isFinite(experience)||experience<0)review.push('Confirm your years of experience.');
 else if(minimum!==null){
  if(experience<minimum)blocked.push('Requires '+minimum+'+ years; profile has '+experience+'.');
  else confirmed.push('Experience: '+experience+' years meets stated '+minimum+' year minimum.');
 }else review.push('No clear minimum experience requirement; review the job description.');
 if(/\b(?:principal|staff|senior|lead|architect|director|manager|head of)\b/i.test(job.title||'')&&Number.isFinite(experience)&&experience<4){
  review.push('Senior-level title: confirm the actual level and responsibilities.');
 }
 const targets=String(profile.locations||'').split(/[,;\n]/).map(normalizedLocation).filter(Boolean);
 const loc=normalizedLocation(job.location),remote=job.workMode==='Remote'||/\bremote\b/.test(loc);
 const mode=profile.workMode||'Any',jobMode=job.workMode||'Any';
 if(mode!=='Any'&&jobMode!=='Any'&&mode!==jobMode)blocked.push('Work mode differs from your preference ('+mode+').');
 if(!targets.length)review.push('Confirm your preferred location.');
 else if(!loc)review.push('Location is unspecified.');
 else if(targets.some(t=>(' '+loc+' ').includes(' '+t+' '))&&!remote)confirmed.push('Location matches your preference.');
 else if(remote){review.push('Remote role: confirm country and work authorization.')}
 else if(profile.relocate==='Yes')review.push('Location differs; confirm relocation and work authorization.');
 else blocked.push('Location does not match your preferences.');
 return {level:blocked.length?'blocked':review.length?'review':'eligible',reasons:[...blocked,...review,...confirmed],minimum};
}
export {eligibility,experienceRequirement};
