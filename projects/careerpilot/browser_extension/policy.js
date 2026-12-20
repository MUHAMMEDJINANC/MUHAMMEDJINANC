// General job boards have manual clipboard-only support. No host permissions or background scripts.
const boardLabels=new Set(['linkedin','indeed','naukri','foundit','monster','glassdoor','wellfound','angel','instahyre','cutshort','hirist','internshala','shine','freshersworld','ziprecruiter','dice','careerbuilder','simplyhired','timesjobs','jora','seek','jobstreet','jobsdb','workindia','apna','jooble','talent','jobrapido','linkedin-cn','naukri-gulf','naukrigulf']);
export const fields=[['fullName','Full name'],['firstName','First name'],['lastName','Last name'],['email','Email address'],['phone','Phone number'],['location','Location'],['linkedin','LinkedIn URL'],['github','GitHub URL'],['portfolio','Portfolio URL'],['experience','Experience'],['notice','Notice period'],['salary','Expected salary'],['authorization','Work authorization']];
export function safeHttps(s){try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}}
export function isBoard(host){return host.toLowerCase().split('.').some(part=>boardLabels.has(part))}
export function allowedForFill(url){try{const u=new URL(url);return !!safeHttps(url)&&!isBoard(u.hostname)&&!/(^|\.)chatgpt\.site$|(^|\.)chatgpt\.com$/.test(u.hostname)}catch{return false}}
export function cleanKit(value){
 if(!value||value.schema!=='careerpilot-application-kit-v1'||!value.candidate||typeof value.candidate!=='object')throw Error('Choose a valid CareerPilot application kit.');
 const limit=(x,n)=>typeof x==='string'?x.trim().slice(0,n):'';
 const candidate={};for(const [key] of fields)candidate[key]=limit(value.candidate[key],500);
 const answers=Array.isArray(value.answers)?value.answers.slice(0,12).filter(x=>x&&typeof x.question==='string'&&typeof x.answer==='string').map(x=>({question:limit(x.question,200),answer:limit(x.answer,1000)})).filter(x=>x.question&&x.answer):[];
 return {schema:value.schema,candidate,answers,job:{title:limit(value.job?.title,150),company:limit(value.job?.company,150),url:safeHttps(value.job?.url)},resumeName:limit(value.resumeName,150)};
}
export function matchesKitPage(url,jobUrl){try{const a=new URL(url),b=new URL(jobUrl),normalize=p=>p.replace(/\/application\/?$/,'').replace(/\/$/,'');return allowedForFill(url)&&!!safeHttps(jobUrl)&&a.origin===b.origin&&normalize(a.pathname)===normalize(b.pathname)&&!/(?:^|\/)(?:login|signin|auth)(?:\/|$)/i.test(a.pathname)}catch{return false}}
// Runs only in the current authorized employer tab. No reading of job text,
// cookies, hidden fields, credentials or non-contact questions. Never clicks submit.
export function fillContactFields(data,expectedOrigin){
 if(location.origin!==expectedOrigin||location.protocol!=='https:')return {filled:0,reason:'Page changed. Open the intended form again.'};
 if(document.querySelector('iframe[src*="captcha" i],iframe[src*="recaptcha" i],iframe[src*="turnstile" i],.g-recaptcha,.h-captcha,.cf-turnstile'))return {filled:0,reason:'Verification may be present. Complete it on the employer site before continuing.'};
 const aliases={
  fullName:['full name','your full name','candidate name','applicant name'],
  firstName:['first name','given name','legal first name'],
  lastName:['last name','family name','surname','legal last name'],
  email:['email','email address','e-mail','e-mail address','personal email','personal email address'],
  phone:['phone','phone number','mobile','mobile number','telephone','telephone number','contact number'],
  linkedin:['linkedin','linkedin url','linkedin profile','linkedin profile url'],
  github:['github','github url','github profile','github profile url'],
  portfolio:['portfolio','portfolio url','personal website','website','website url']
 };
 const autocomplete={'name':'fullName','given-name':'firstName','family-name':'lastName','email':'email','tel':'phone'};
 const norm=s=>String(s||'').toLowerCase().replace(/[*:]/g,'').replace(/\s+/g,' ').trim();
 let filled=0;
 for(const el of document.querySelectorAll('input')){
  if(filled>=15)break;
  if(!['text','email','tel','url'].includes(el.type)||el.disabled||el.readOnly||el.value||el.autocomplete==='off'||!el.getClientRects().length)continue;
  const style=getComputedStyle(el);if(style.visibility!=='visible'||style.display==='none'||style.opacity==='0')continue;
  const label=norm(Array.from(el.labels||[]).map(x=>x.textContent).join(' ')||el.getAttribute('aria-label')||el.getAttribute('placeholder'));
  if(/password|passcode|otp|token|secret|captcha|bank|government|passport|social security|aadhaar|salary|sponsor|authorization|screening|ethnicity|gender|disabil|consent|confirm|repeat|reference|recruiter|emergency/.test(label+' '+(el.name||'')))continue;
  const explicit=Object.keys(aliases).find(k=>aliases[k].includes(label));const auto=autocomplete[norm(el.autocomplete)];
  const key=explicit||(!label?auto:undefined);if(!key||!data[key])continue;
  if(['linkedin','github','portfolio'].includes(key)){try{const u=new URL(data[key]);if(u.protocol!=='https:')continue}catch{continue}}
  const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set;if(!setter)continue;
  setter.call(el,data[key]);el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));filled++;
 }
 return {filled};
}
