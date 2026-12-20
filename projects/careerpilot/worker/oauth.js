// Official profile-linking OAuth; never a job search or application permission.
const portalOAuth={
 linkedin:{label:'LinkedIn',auth:'https://www.linkedin.com/oauth/v2/authorization',token:'https://www.linkedin.com/oauth/v2/accessToken',userinfo:'https://api.linkedin.com/v2/userinfo',scope:'openid profile email',env:'LINKEDIN'},
 indeed:{label:'Indeed',auth:'https://secure.indeed.com/oauth/v2/authorize',token:'https://apis.indeed.com/oauth/v2/tokens',userinfo:'https://secure.indeed.com/v2/api/userinfo',scope:'email',env:'INDEED',pkce:true,issuer:'https://secure.indeed.com'}
};
const b64url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const randomOAuth=()=>b64url(crypto.getRandomValues(new Uint8Array(32)));
async function shaOAuth(v){return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))))}
const oauthCallback=(url,p)=>url.origin+'/api/integrations/'+p+'/callback';
const oauthConfig=(env,p)=>({id:env[portalOAuth[p].env+'_CLIENT_ID'],secret:env[portalOAuth[p].env+'_CLIENT_SECRET']});
function callbackResult(url,p,result){return new Response(null,{status:303,headers:{Location:url.origin+'/?portal='+p+'&link='+result,'cache-control':'no-store','referrer-policy':'no-referrer'}})}
async function providerJSON(url,options){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
 try{const r=await fetch(url,{...options,redirect:'error',signal:controller.signal});if(!r.ok)throw Error('Provider request failed');const raw=await r.text();if(raw.length>200000)throw Error('Provider response too large');return JSON.parse(raw)}finally{clearTimeout(timer)}
}
async function integrationRoute(req,env,uid,url){
 if(url.pathname==='/api/integrations'&&req.method==='GET'){
  const rows=await env.DB.prepare('SELECT provider,email,display_name,linked_at FROM portal_links WHERE user_id=?').bind(uid).all();
  return json({providers:Object.entries(portalOAuth).map(([p,c])=>{const cred=oauthConfig(env,p),linked=rows.results.find(x=>x.provider===p);return {id:p,label:c.label,configured:!!(cred.id&&cred.secret),scope:c.scope,callback:oauthCallback(url,p),linked:linked?{email:linked.email,name:linked.display_name,at:linked.linked_at}:null,applications:false}}).concat([{id:'naukri',label:'Naukri',configured:false,partnerDocsRequired:true,applications:false}])});
 }
 const match=url.pathname.match(/^\/api\/integrations\/(linkedin|indeed)(?:\/(start|callback))?$/);if(!match)return json({detail:'Integration not supported'},404);
 const [,p,action]=match,c=portalOAuth[p],cred=oauthConfig(env,p);
 if(!action&&req.method==='DELETE'){
  await env.DB.batch([env.DB.prepare('DELETE FROM portal_links WHERE user_id=? AND provider=?').bind(uid,p),env.DB.prepare('DELETE FROM oauth_states WHERE user_id=? AND provider=?').bind(uid,p)]);
  return json({unlinked:true});
 }
 if(action==='start'&&req.method==='POST'){
  if(!cred.id||!cred.secret)return json({detail:c.label+' developer credentials are not configured. Identity linking only; job application access is separate.'},503);
  const state=randomOAuth(),verifier=c.pkce?randomOAuth():'',hash=await shaOAuth(state),expires=Date.now()+600000;
  await env.DB.batch([env.DB.prepare('DELETE FROM oauth_states WHERE expires_at<? OR (user_id=? AND provider=?)').bind(Date.now(),uid,p),env.DB.prepare('INSERT INTO oauth_states(state_hash,user_id,provider,expires_at,verifier) VALUES (?,?,?,?,?)').bind(hash,uid,p,expires,verifier)]);
  const auth=new URL(c.auth);auth.search=new URLSearchParams({response_type:'code',client_id:cred.id,redirect_uri:oauthCallback(url,p),scope:c.scope,state});
  if(c.pkce){auth.searchParams.set('code_challenge',await shaOAuth(verifier));auth.searchParams.set('code_challenge_method','S256')}
  return json({authorizationUrl:auth.href});
 }
 if(action==='callback'&&req.method==='GET'){
  const state=url.searchParams.get('state')||'',code=url.searchParams.get('code')||'';
  if(!/^[A-Za-z0-9_-]{43}$/.test(state))return callbackResult(url,p,'invalid');
  const hash=await shaOAuth(state);
  const attempt=await env.DB.prepare('SELECT verifier FROM oauth_states WHERE state_hash=? AND user_id=? AND provider=? AND expires_at>?').bind(hash,uid,p,Date.now()).first();
  if(!attempt)return callbackResult(url,p,'invalid');
  const consumed=await env.DB.prepare('DELETE FROM oauth_states WHERE state_hash=? AND user_id=? AND provider=? AND expires_at>?').bind(hash,uid,p,Date.now()).run();
  if(!consumed.meta.changes)return callbackResult(url,p,'invalid');
  if(url.searchParams.has('error'))return callbackResult(url,p,'canceled');
  if(!code||code.length>4000||!cred.id||!cred.secret||(c.issuer&&url.searchParams.has('iss')&&url.searchParams.get('iss')!==c.issuer))return callbackResult(url,p,'invalid');
  try{
   const body=new URLSearchParams({grant_type:'authorization_code',client_id:cred.id,client_secret:cred.secret,code,redirect_uri:oauthCallback(url,p)});
   if(c.pkce)body.set('code_verifier',attempt.verifier);
   const token=await providerJSON(c.token,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body});
   if(typeof token.access_token!=='string'||!token.access_token||token.access_token.length>20000)throw Error('Missing access token');
   const profile=await providerJSON(c.userinfo,{method:'GET',headers:{Authorization:'Bearer '+token.access_token,Accept:'application/json'}});
   if(typeof profile.sub!=='string'||!profile.sub||profile.sub.length>500)throw Error('Missing provider subject');
   // No access, refresh, or ID tokens are persisted. No application access is implied.
   await env.DB.prepare('INSERT INTO portal_links(user_id,provider,subject,email,display_name,linked_at) VALUES (?,?,?,?,?,?) ON CONFLICT(user_id,provider) DO UPDATE SET subject=excluded.subject,email=excluded.email,display_name=excluded.display_name,linked_at=excluded.linked_at').bind(uid,p,profile.sub,typeof profile.email==='string'?profile.email.slice(0,320):'',typeof profile.name==='string'?profile.name.slice(0,250):'',new Date().toISOString()).run();
   return callbackResult(url,p,'success');
  }catch{return callbackResult(url,p,'failed')}
 }
 return json({detail:'Not found'},404);
}
