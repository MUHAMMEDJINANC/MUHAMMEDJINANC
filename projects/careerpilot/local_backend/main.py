"""Local-only CareerPilot Phase 1 API. Run with uvicorn local_backend.main:app."""
import os, sqlite3, json, hashlib, hmac, secrets, time, re, uuid, io
from pathlib import Path
from contextlib import contextmanager
from urllib.parse import quote
import jwt
import fitz
from docx import Document
from fastapi import FastAPI, Request, HTTPException, Response
from fastapi.responses import JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from local_backend.feeds import valid_source, read_feed

BASE=Path(__file__).resolve().parents[1]
DATA=Path(os.environ.get('CAREERPILOT_DATA',str(BASE/'data'))).resolve()
DATA.mkdir(parents=True,exist_ok=True,mode=0o700)
SECRET_PATH=DATA/'session.secret'
if not SECRET_PATH.exists():
    try:
        fd=os.open(SECRET_PATH,os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
        with os.fdopen(fd,'w') as f:f.write(secrets.token_hex(48))
    except FileExistsError: pass
SECRET=os.environ.get('JWT_SECRET') or SECRET_PATH.read_text().strip()
DB=DATA/'careerpilot.sqlite3'
MAX=5*1024*1024
COOKIE='careerpilot_session'
SECURE=os.environ.get('SECURE_COOKIES','0')=='1'
@contextmanager
def connection():
    c=sqlite3.connect(DB,timeout=15)
    c.row_factory=sqlite3.Row
    try:
        with c:yield c
    finally:c.close()
with connection() as c:
    c.executescript((Path(__file__).parent/'schema.sql').read_text())
app=FastAPI(title='CareerPilot',version='0.2.0',description='Resume matching, read-only job discovery and tracking API')
def get_user(req):
    try:
        token=req.cookies.get(COOKIE,'')
        data=jwt.decode(token,SECRET,algorithms=['HS256'],options={'require':['exp','sub','iat','jti']})
        with connection() as c:
            user=c.execute('SELECT u.id,u.email,u.name FROM accounts u JOIN sessions s ON s.user_id=u.id WHERE u.id=? AND s.id=? AND s.expires_at>?',(data['sub'],data['jti'],int(time.time()))).fetchone()
        if user:return dict(user)
    except jwt.PyJWTError:pass
    raise HTTPException(401,'Sign in to your workspace.')
def encode_password(p):
    salt=secrets.token_hex(16)
    return salt+':'+hashlib.scrypt(p.encode(),salt=bytes.fromhex(salt),n=2**14,r=8,p=1).hex()
def verify(p,stored):
    salt,digest=stored.split(':')
    return hmac.compare_digest(hashlib.scrypt(p.encode(),salt=bytes.fromhex(salt),n=2**14,r=8,p=1).hex(),digest)
def session(response,user_id):
    sid=str(uuid.uuid4()); expiry=int(time.time())+12*3600
    with connection() as c:c.execute('INSERT INTO sessions VALUES (?,?,?)',(sid,user_id,expiry))
    token=jwt.encode({'sub':user_id,'jti':sid,'iat':int(time.time()),'exp':expiry},SECRET,algorithm='HS256')
    response.set_cookie(COOKIE,token,httponly=True,samesite='strict',secure=SECURE,max_age=12*3600)
@app.middleware('http')
async def protection(req,call_next):
    if req.url.path.startswith('/api/') and req.method not in ('GET','HEAD','OPTIONS'):
        origin=req.headers.get('origin')
        if origin and origin != str(req.base_url).rstrip('/'):return JSONResponse({'detail':'Origin not allowed'},403)
    response=await call_next(req)
    response.headers['X-Content-Type-Options']='nosniff'
    if req.url.path.startswith('/api/'):response.headers['Cache-Control']='no-store'
    return response
@app.get('/api/config')
def config():return {'local':True}
@app.get('/api/health')
def health():
    with connection() as c:c.execute('SELECT 1')
    return {'status':'ok'}
@app.post('/api/register')
async def register(req:Request,response:Response):
    data=await req.json();email=str(data.get('email','')).lower().strip();p=str(data.get('password',''));name=str(data.get('name','')).strip()
    if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+',email) or len(email)>254 or not 12<=len(p)<=256 or not 1<=len(name)<=120:raise HTTPException(400,'Valid name, email and password (12–256 characters) required.')
    uid=str(uuid.uuid4())
    try:
        with connection() as c:c.execute('INSERT INTO accounts (id,email,name,password) VALUES (?,?,?,?)',(uid,email,name,encode_password(p)))
    except sqlite3.IntegrityError:raise HTTPException(409,'Account already registered.')
    session(response,uid);return {'ok':True}
@app.post('/api/login')
async def login(req:Request,response:Response):
    d=await req.json();email=str(d.get('email','')).lower().strip();p=str(d.get('password',''))
    if not 1<=len(p)<=256:raise HTTPException(401,'Invalid credentials')
    with connection() as c:
        t=int(time.time());c.execute('DELETE FROM login_attempts WHERE time<?',(t-300,))
        client=req.client.host if req.client else 'unknown'
        n=c.execute('SELECT COUNT(*) FROM login_attempts WHERE client=?',(client,)).fetchone()[0]
        if n>=15:raise HTTPException(429,'Too many sign-in attempts. Try again in five minutes.')
        c.execute('INSERT INTO login_attempts VALUES (?,?)',(client,t))
        row=c.execute('SELECT * FROM accounts WHERE email=?',(email,)).fetchone()
    if not row or not verify(p,row['password']):raise HTTPException(401,'Invalid credentials')
    session(response,row['id']);return {'ok':True}
@app.post('/api/logout')
def logout(req:Request,response:Response):
    get_user(req)
    try:
        d=jwt.decode(req.cookies[COOKIE],SECRET,algorithms=['HS256'])
        with connection() as c:c.execute('DELETE FROM sessions WHERE id=?',(d['jti'],))
    except jwt.PyJWTError:pass
    response.delete_cookie(COOKIE);return {'ok':True}
@app.get('/api/state')
def state(req:Request):
    user=get_user(req)
    with connection() as c:r=c.execute('SELECT state,revision FROM workspaces WHERE user_id=?',(user['id'],)).fetchone()
    return {'user':user,'state':json.loads(r['state']) if r else {},'revision':r['revision'] if r else 0,'local':True}
def validate(s):
    try:
        p=s['profile'];w=p['weights']
        if len(w)!=5 or sum(w)!=100 or any(not isinstance(x,(float,int)) or not 0<=x<=100 for x in w) or not 1<=p['target']<=1000 or not 0<=p['threshold']<=100:return False
        for k,v in [('resumes',25),('jobs',500),('portals',50),('events',300)]:
            if not isinstance(s[k],list) or len(s[k])>v:return False
            for item in s[k]:uuid.UUID(item['id'])
        for r in s['resumes']:
            if not isinstance(r['text'],str) or len(r['text'])>60000 or not isinstance(r['skills'],list):return False
        for j in s['jobs']:
            if not isinstance(j['description'],str) or len(j['description'])>60000:return False
        sources=s.get('sources',[])
        if not isinstance(sources,list) or len(sources)>12 or not all(valid_source(f) for f in sources):return False
        if len({(f['provider'],f['board'].lower()) for f in sources})!=len(sources):return False
        for f in sources:uuid.UUID(f['id'])
        a=s.get('automation')
        if a is not None and (not isinstance(a,dict) or not all(isinstance(a.get(k),bool) for k in ['autoQueue','matchOnly','autoRefresh']) or a.get('interval') not in [15,30,60] or not isinstance(a.get('maxImport'),int) or not 1<=a['maxImport']<=100):return False
        return True
    except (ValueError,KeyError,TypeError,AttributeError):return False
@app.put('/api/state')
async def put_state(req:Request):
    uid=get_user(req)['id'];raw=await req.body()
    if len(raw)>1500000:raise HTTPException(413,'Workspace too large')
    try:d=json.loads(raw);s=d['state'];rev=d['revision']
    except Exception:raise HTTPException(400,'Invalid JSON')
    if not validate(s) or not isinstance(rev,int) or rev<0:raise HTTPException(400,'Invalid workspace data')
    with connection() as c:
        c.execute('BEGIN IMMEDIATE')
        current=c.execute('SELECT revision FROM workspaces WHERE user_id=?',(uid,)).fetchone()
        if (current['revision'] if current else 0)!=rev:raise HTTPException(409,'Workspace changed in another tab; refresh and retry.')
        c.execute('INSERT INTO workspaces(user_id,state,revision) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET state=excluded.state,revision=excluded.revision,updated_at=CURRENT_TIMESTAMP',(uid,json.dumps(s),rev+1))
    return {'revision':rev+1}
@app.delete('/api/state')
def delete_state(req:Request):
    uid=get_user(req)['id']
    with connection() as c:
        c.execute('DELETE FROM resume_files WHERE user_id=?',(uid,));c.execute('DELETE FROM feed_runs WHERE user_id=?',(uid,));c.execute('DELETE FROM workspaces WHERE user_id=?',(uid,))
    return {'deleted':True}
@app.put('/api/resumes/{rid}')
async def put_resume(rid:uuid.UUID,req:Request,name:str):
    uid=get_user(req)['id'];b=await req.body()
    if not 4<=len(b)<=MAX or len(name)>200 or '\n' in name or '\r' in name:raise HTTPException(400,'Invalid file')
    pdf=name.lower().endswith('.pdf')
    if pdf and b.startswith(b'%PDF-'):ctype='application/pdf'
    elif name.lower().endswith('.docx') and b.startswith(b'PK\x03\x04'):ctype='application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    else:raise HTTPException(400,'Only valid PDF or DOCX files supported')
    with connection() as c:c.execute('INSERT INTO resume_files(user_id,resume_id,name,content_type,bytes) VALUES (?,?,?,?,?) ON CONFLICT(user_id,resume_id) DO UPDATE SET name=excluded.name,content_type=excluded.content_type,bytes=excluded.bytes',(uid,str(rid),name,ctype,b))
    return {'saved':True}
@app.get('/api/resumes/{rid}')
def get_resume(rid:uuid.UUID,req:Request):
    uid=get_user(req)['id']
    with connection() as c:r=c.execute('SELECT name,content_type,bytes FROM resume_files WHERE user_id=? AND resume_id=?',(uid,str(rid))).fetchone()
    if not r:raise HTTPException(404,'Resume file not found')
    return Response(r['bytes'],media_type=r['content_type'],headers={'Content-Disposition':"attachment; filename*=UTF-8''"+quote(r['name'])})
@app.delete('/api/resumes/{rid}')
def delete_resume(rid:uuid.UUID,req:Request):
    uid=get_user(req)['id']
    with connection() as c:c.execute('DELETE FROM resume_files WHERE user_id=? AND resume_id=?',(uid,str(rid)))
    return {'deleted':True}
@app.post('/api/parse')
async def parse(req:Request):
    get_user(req);b=await req.body()
    if len(b)>MAX:raise HTTPException(413,'File exceeds 5 MB')
    try:
        if b.startswith(b'%PDF-'):
            with fitz.open(stream=b,filetype='pdf') as doc:text='\n'.join(p.get_text() for p in list(doc)[:20])
        elif b.startswith(b'PK\x03\x04'):
            import zipfile
            with zipfile.ZipFile(io.BytesIO(b)) as z:
                if sum(i.file_size for i in z.infolist())>20*1024*1024:raise ValueError('archive too large')
            text='\n'.join(p.text for p in Document(io.BytesIO(b)).paragraphs)
        else:raise ValueError('Unknown type')
        return {'text':text[:60000]}
    except Exception:raise HTTPException(400,'Cannot read resume; paste text manually')
@app.post('/api/discover')
async def discover(req:Request):
    uid=get_user(req)['id']
    try:
        raw=await req.body()
        if len(raw)>2048:raise ValueError()
        rid=str(uuid.UUID(json.loads(raw)['sourceId']))
    except Exception:raise HTTPException(400,'Invalid scan request')
    with connection() as c:
        row=c.execute('SELECT state FROM workspaces WHERE user_id=?',(uid,)).fetchone()
        source=next((f for f in (json.loads(row['state']).get('sources',[]) if row else []) if f.get('id')==rid),None)
        if not valid_source(source) or not source.get('enabled'):raise HTTPException(404,'Save and enable the employer feed before scanning.')
        stamp=int(time.time()*1000)
        updated=c.execute('INSERT INTO feed_runs(user_id,source_id,last_attempt) VALUES (?,?,?) ON CONFLICT(user_id,source_id) DO UPDATE SET last_attempt=excluded.last_attempt WHERE feed_runs.last_attempt <= ?',(uid,rid,stamp,stamp-60000))
        if not updated.rowcount:raise HTTPException(429,'This feed was scanned recently. Wait at least one minute.')
    try:return await read_feed(source)
    except (ValueError,TypeError,AttributeError) as exc:raise HTTPException(502,str(exc) if isinstance(exc,ValueError) else 'Unexpected provider response')

app.mount('/',StaticFiles(directory=BASE/'ui',html=True),name='ui')
