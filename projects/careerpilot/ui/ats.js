import {experienceRequirement} from './eligibility.js';

// Reproducible resume-to-JD comparison. This is a heuristic, not an employer ATS.
const skills=[
 ['Java'],['JavaScript','JS','ECMAScript'],['TypeScript','TS'],['Python'],['C++','CPP'],['C#','C sharp'],['.NET','dotnet','ASP.NET'],['Kotlin'],['Swift'],['Golang','Go programming'],['Rust'],['PHP'],['Ruby'],['Scala'],['R programming'],['HTML','HTML5'],['CSS','CSS3'],['React','React.js','ReactJS'],['Next.js','NextJS'],['Angular','AngularJS'],['Vue','Vue.js','VueJS'],['Node.js','NodeJS','Node JS'],['Express.js','ExpressJS'],['Spring Boot','SpringBoot'],['Spring Framework','Spring MVC'],['Hibernate'],['JPA','Jakarta Persistence'],['FastAPI','Fast API'],['Django'],['Flask'],['REST API','REST APIs','RESTful','RESTful APIs','REST web services'],['GraphQL'],['Microservices','Microservice architecture'],['SQL','Structured Query Language'],['MySQL'],['PostgreSQL','Postgres'],['SQL Server','MSSQL'],['Oracle Database','Oracle SQL'],['MongoDB'],['Redis'],['NoSQL'],['BigQuery','Big Query'],['Snowflake'],['Databricks'],['Apache Spark','PySpark','Spark'],['Apache Kafka','Kafka'],['Airflow','Apache Airflow'],['dbt'],['ETL','Extract Transform Load'],['ELT'],['Data pipelines','Data pipeline'],['Data modeling','Data modelling'],['Data warehousing','Data warehouse'],['Data quality'],['Data governance'],['Data reconciliation','Financial reconciliation'],['Google Cloud Storage','GCS'],['Google Cloud','GCP','Google Cloud Platform'],['AWS','Amazon Web Services'],['Azure','Microsoft Azure'],['Docker'],['Kubernetes','K8s'],['Terraform'],['Linux'],['Git'],['GitHub'],['GitLab'],['CI/CD','CICD','Continuous Integration','Continuous Delivery'],['Jenkins'],['Playwright'],['Selenium'],['Testsigma'],['Cypress'],['JMeter','Apache JMeter'],['LoadRunner'],['Unit testing','Unit tests'],['Integration testing'],['Regression testing'],['Test automation','Automated testing','Automation testing'],['API testing'],['Performance testing','Load testing'],['Agile','Scrum'],['Jira'],['Machine learning','ML'],['Deep learning'],['Generative AI','GenAI','Gen AI'],['Large language models','LLM','LLMs'],['RAG','Retrieval Augmented Generation','Retrieval-Augmented Generation'],['LangChain'],['LangGraph'],['Prompt engineering'],['TensorFlow'],['PyTorch'],['Scikit-learn','sklearn'],['NumPy'],['Pandas'],['OpenCV'],['Computer vision'],['Natural language processing','NLP'],['Power BI','PowerBI'],['Tableau'],['Microsoft Excel','Excel'],['SAP'],['Salesforce'],['Project management'],['Stakeholder management'],['Business analysis'],['Requirements gathering'],['Financial reporting'],['Financial modeling','Financial modelling'],['Customer service'],['Customer support'],['Digital marketing'],['SEO','Search engine optimization'],['Content strategy'],['Technical writing'],['Communication skills'],['Problem solving','Problem-solving'],['Leadership'],['System design'],['Object-oriented programming','OOP'],['Data structures'],['Algorithms'],['Design patterns'],['Distributed systems'],['API integration','API integrations'],['BLE','Bluetooth Low Energy'],['.NET MAUI','MAUI'],['Raspberry Pi']
];
const normalize=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[–—]/g,'-').replace(/\s+/g,' ').trim();
const reEsc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const has=(text,term)=>new RegExp('(^|[^a-z0-9+#.])'+reEsc(normalize(term))+'(?=$|[^a-z0-9+#.]|\\.(?![a-z0-9]))','i').test(text);
const stop=new Set(('a an and are as at be been being by can could did do does doing for from had has have having how i if in into is it its may more most must no not of on or our out over per should so than that the their them then there these they this those through to under up upon us use used uses using very was we were what when where which who will with would you your years year yrs experience required requirements qualifications qualification preferred desirable essential minimum maximum plus nice role job position candidate candidates ideal looking seeking company team teams work working employment equal opportunity opportunities employer benefits salary compensation competitive apply application applications join offer offers including include excellent strong demonstrated proven ability skills skill knowledge understanding proficiency proficient relevant responsibilities responsibility description professional professionals related degree bachelors bachelor masters master education equivalent background').split(' '));
function words(text){return normalize(text).match(/[a-z][a-z0-9+#]*(?:[.-][a-z0-9+#]+)*/g)||[]}
function stem(w){if(w.length>5&&w.endsWith('ies'))return w.slice(0,-3)+'y';if(w.length>5&&w.endsWith('ing'))return w.slice(0,-3);if(w.length>5&&w.endsWith('ed'))return w.slice(0,-2);if(w.length>4&&w.endsWith('s')&&!w.endsWith('ss'))return w.slice(0,-1);return w}
function classify(jd){
 let mode='required';const lines=[];
 for(const raw of String(jd).split(/\n+/)){
  const line=raw.trim().replace(/^[-*•]\s*/, '');if(!line)continue;
  if(/^(?:benefits|what we offer|about us|about the company|equal opportunity|compensation|perks)\s*[:.]?$/i.test(line)){mode='skip';continue}
  if(/^(?:preferred|nice to have|desirable|bonus|good to have|optional)(?:\s+(?:skills|qualifications|requirements|experience))?\s*[:.]?$/i.test(line)){mode='preferred';continue}
  if(/^(?:required|minimum|essential|must.have|basic|required qualifications|responsibilities|key responsibilities|what you.ll do|what you bring|qualifications|requirements)(?:\s+(?:skills|qualifications|requirements|experience))?\s*[:.]?$/i.test(line)){mode='required';continue}
  if(mode==='skip')continue;
  const preferred=/^(?:preferred|nice to have|desirable|bonus|optional)\b|\b(?:is a plus|would be a plus|nice to have|preferred)\b/i.test(line);
  const required=/^(?:must have|required|essential|minimum)\b/i.test(line);
  lines.push({text:normalize(line),priority:required?'required':preferred?'preferred':mode});
 }
 return lines.length?lines:[{text:normalize(jd),priority:'required'}];
}
function detectedExperience(resume){
 // Only use stated years, not inferred date ranges or invented experience.
 const matches=[];
 for(const pattern of [/\b(\d{1,2}(?:\.\d+)?)\s*(?:\+|or more)?\s*(?:years?|yrs?)\s*(?:['’]\s*)?(?:of\s+)?(?:(?:professional|relevant|overall|hands-on|work|industry|technical|software development|data engineering|backend|engineering)\s+){0,4}experience\b/gi,/\b(?:total|overall|professional|relevant)?\s*experience\s*[:=-]\s*(\d{1,2}(?:\.\d+)?)\s*(?:\+\s*)?(?:years?|yrs?)\b/gi]){
  for(const m of resume.matchAll(pattern)){const n=Number(m[1]);if(n>=0&&n<=40)matches.push(n)}
 }
 return matches.length?Math.max(...matches):null;
}
function analyzeATS(jdInput,resumeInput){
 const jd=String(jdInput||'').slice(0,60000).trim(),resume=String(resumeInput||'').slice(0,60000).trim();
 if(jd.length<30||words(jd).length<5)throw Error('Paste a more detailed job description (at least 30 characters and 5 words).');
 if(resume.length<50||words(resume).length<8)throw Error('A readable resume is required. Upload or paste at least 50 characters and 8 words.');
 const lines=classify(jd),rText=normalize(resume),skillMatches=[];
 for(const aliases of skills){
  const found=lines.filter(l=>aliases.some(a=>has(l.text,a)));
  if(!found.length)continue;
  const required=found.some(l=>l.priority==='required');
  skillMatches.push({label:aliases[0],priority:required?'Required / core':'Preferred',weight:required?2:1,matched:aliases.some(a=>has(rText,a))});
 }
 const totalWeight=skillMatches.reduce((n,x)=>n+x.weight,0);
 const skillRatio=totalWeight?skillMatches.reduce((n,x)=>n+(x.matched?x.weight:0),0)/totalWeight:0;
 // Use unique normalized terms, not word counts: repetition does not inflate the score.
 const kw=new Map();
 for(const line of lines)for(const word of words(line.text)){
  if(word.length<3||stop.has(word)||/^(?:www\.|https?)/.test(word))continue;
  const st=stem(word);if(stop.has(st))continue;
  const existing=kw.get(st),weight=line.priority==='required'?2:1;
  if(!existing||weight>existing.weight)kw.set(st,{label:word,weight});
 }
 const resumeWords=new Set(words(resume).map(stem));
 // Recognized skill aliases also count toward their equivalent job keywords.
 for(const match of skillMatches.filter(x=>x.matched)){const aliases=skills.find(x=>x[0]===match.label)||[];for(const alias of aliases)for(const w of words(alias))resumeWords.add(stem(w));}
 const keywords=[...kw.entries()].sort((a,b)=>b[1].weight-a[1].weight).slice(0,60).map(([key,item])=>({...item,matched:resumeWords.has(key)}));
 const kwWeight=keywords.reduce((n,x)=>n+x.weight,0),kwRatio=kwWeight?keywords.reduce((n,x)=>n+(x.matched?x.weight:0),0)/kwWeight:0;
 const minimum=experienceRequirement({description:jd}),candidate=detectedExperience(resume);
 const expApplicable=minimum!==null;
 const expRatio=expApplicable?(minimum===0?1:candidate===null?0:Math.max(0,Math.min(1,candidate/minimum))):0;
 const wordCount=words(resume).length;
 const checks=[
  {label:'Readable extracted text',passed:wordCount>=50&&((resume.match(/\ufffd/g)||[]).length<5)},
  {label:'Contact email or professional profile link',passed:/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b|linkedin\.com\/in\//i.test(resume)},
  {label:'Experience or work history section',passed:/^\s*(?:(?:professional|work|employment|relevant|industry)\s+)?(?:experience|work history|employment history|projects)\s*[:–-]?\s*$/im.test(resume)},
  {label:'Skills or technical skills section',passed:/^\s*(?:(?:technical|core|professional)\s+)?(?:skills|technologies|competencies|technical expertise)\s*[:–-]?\s*$/im.test(resume)},
  {label:'Education or certification section',passed:/^\s*(?:education|qualifications|certifications|training|academic background)\s*[:–-]?\s*$/im.test(resume)}
 ];
 const readiness=checks.filter(x=>x.passed).length/checks.length;
 // Reallocate unavailable criteria, so unspecified experience is not penalized.
 const maxSkill=totalWeight?55:0,maxExp=expApplicable?10:0,maxKW=80-maxSkill+(10-maxExp);
 const sections=[
  {label:'Job skills & requirements',points:Math.round(maxSkill*skillRatio),max:maxSkill,detail:totalWeight?skillMatches.filter(x=>x.matched).length+' of '+skillMatches.length+' recognized skills matched (core counts twice)':'No catalogued skills found; weight moved to keyword match.'},
  {label:'Relevant keywords',points:Math.round(maxKW*kwRatio),max:maxKW,detail:keywords.filter(x=>x.matched).length+' of '+keywords.length+' unique job terms matched'},
  {label:'Experience evidence',points:Math.round(maxExp*expRatio),max:maxExp,detail:!expApplicable?'No clear minimum in the JD; weight moved to keywords.':candidate===null?'JD requests '+minimum+'+ years; resume does not explicitly state total experience.':candidate+' stated years; JD asks for '+minimum+'+ years.'},
  {label:'Text & section readiness',points:Math.round(10*readiness),max:10,detail:checks.filter(x=>x.passed).length+' of '+checks.length+' text checks passed'}
 ];
 const score=sections.reduce((n,x)=>n+x.points,0);
 const missing=skillMatches.filter(x=>!x.matched),matched=skillMatches.filter(x=>x.matched);
 const tips=[];
 if(missing.length)tips.push('If you genuinely have these skills, describe them with examples in your resume: '+missing.slice(0,8).map(x=>x.label).join(', ')+'. Do not add skills you do not have.');
 if(expApplicable&&candidate===null)tips.push('If accurate, state your total relevant experience explicitly; review the job’s experience minimum.');
 else if(expApplicable&&candidate<minimum)tips.push('The stated experience is below the JD minimum. Review eligibility rather than overstating your experience.');
 if(checks.some(x=>!x.passed))tips.push('Improve machine-readable structure: use standard section headings, selectable text and clear contact details.');
 if(keywords.some(x=>!x.matched))tips.push('Use the employer’s terminology naturally in achievements and project descriptions where it reflects your actual work.');
 if(!tips.length)tips.push('Review the job-specific requirements manually and keep evidence-backed achievements concise.');
 return {score,sections,matched,missing,keywords,checks,minimum,candidate,tips,limited:words(jd).length<25||keywords.length<8};
}
export {analyzeATS};
