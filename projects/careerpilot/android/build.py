import struct as s, hashlib as h, zlib, zipfile, io, base64, datetime, pathlib, os
from PIL import Image, ImageDraw
from cryptography import x509
from cryptography.x509.oid import NameOID
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa,padding
from cryptography.hazmat.primitives.serialization import pkcs7
P=pathlib.Path(__file__).resolve().parent
OUT=P.parent/'CareerPilot.apk'
URL='https://careerpilot-job-workspace.arcaneledge1024.chatgpt.site/'
PKG='com.careerpilot.mobile'
ACT='Lcom/careerpilot/mobile/MainActivity;'
def U(*a): return s.pack('<'+'I'*len(a),*a)
def H(*a): return s.pack('<'+'H'*len(a),*a)
def pad(b): return b+b'\0'*(-len(b)%4)
def chunk(t,hs,body): return H(t,hs)+U(8+len(body))+body
def pool(ss):
    offsets=[]; data=b''
    for st in ss:
        raw=st.encode('utf-8'); assert len(raw)<128 and len(st)<128
        offsets.append(len(data)); data+=bytes([len(st),len(raw)])+raw+b'\0'
    return chunk(1,28,U(len(ss),0,0x100,28+4*len(ss),0)+U(*offsets)+pad(data))
N=0xffffffff
def manifest():
    ids={'label':0x01010001,'icon':0x01010002,'name':0x01010003,'exported':0x01010010,'minSdkVersion':0x0101020c,'versionCode':0x0101021b,'versionName':0x0101021c,'targetSdkVersion':0x01010270,'allowBackup':0x01010280}
    names=sorted(ids,key=ids.get)
    ss=names+['android','http://schemas.android.com/apk/res/android','manifest','package',PKG,'1.0.0','uses-sdk','application','CareerPilot','activity',PKG+'.MainActivity','intent-filter','action','android.intent.action.MAIN','category','android.intent.category.LAUNCHER']
    idx=ss.index; ns=idx(ss[len(names)+1]); prefix=idx('android')
    def node(t,body): return chunk(t,16,U(1,N)+body)
    def attr(k,t,v):
        data=idx(v) if t==3 else v
        return U(ns if k in ids else N,idx(k),data if t==3 else N)+H(8)+bytes([0,t])+U(data)
    def start(tag,attrs=()):
        attrs=sorted(attrs,key=lambda a: ids.get(a[0],0))
        return node(0x102,U(N,idx(tag))+H(20,20,len(attrs),0,0,0)+b''.join(attr(*a) for a in attrs))
    def end(tag): return node(0x103,U(N,idx(tag)))
    body=pool(ss)+chunk(0x180,8,U(*(ids[n] for n in names)))+node(0x100,U(prefix,ns))
    body+=start('manifest',[('package',3,PKG),('versionCode',16,1),('versionName',3,'1.0.0')])
    body+=start('uses-sdk',[('minSdkVersion',16,24),('targetSdkVersion',16,35)])+end('uses-sdk')
    body+=start('application',[('label',3,'CareerPilot'),('icon',1,0x7f010000),('allowBackup',18,0)])
    body+=start('activity',[('name',3,PKG+'.MainActivity'),('exported',18,0xffffffff)])
    body+=start('intent-filter')+start('action',[('name',3,'android.intent.action.MAIN')])+end('action')+start('category',[('name',3,'android.intent.category.LAUNCHER')])+end('category')+end('intent-filter')+end('activity')+end('application')+end('manifest')+node(0x101,U(prefix,ns))
    return chunk(3,8,body)
def res():
    gp=pool(['res/drawable/careerpilot.png']); tp=pool(['drawable']); kp=pool(['careerpilot'])
    spec=chunk(0x202,16,bytes([1,0,0,0])+U(1,0x40000000))
    config=U(64)+bytes(60)
    entry=H(8,0)+U(0)+H(8)+bytes([0,3])+U(0)
    ty=chunk(0x201,84,bytes([1,0,0,0])+U(1,88)+config+U(0)+entry)
    name=PKG.encode('utf-16le').ljust(256,b'\0')
    package=chunk(0x200,288,U(0x7f)+name+U(288,1,288+len(tp),1,0)+tp+kp+spec+ty)
    return chunk(2,12,U(1)+gp+package)
def icon():
    im=Image.new('RGBA',(192,192),(0,0,0,0)); d=ImageDraw.Draw(im); d.rounded_rectangle((9,9,182,182),radius=40,fill='#5946D9'); d.polygon([(44,83),(152,43),(121,151),(90,119),(75,137),(79,97)],fill='white'); d.polygon([(79,97),(152,43),(90,119),(75,137)],fill='#CFC6FF'); b=io.BytesIO(); im.save(b,format='PNG'); return b.getvalue()
def leb(x):
    out=bytearray()
    while x>=128: out.append((x&127)|128); x>>=7
    return bytes(out)+bytes([x])
def dex():
    Activity='Landroid/app/Activity;'; Bundle='Landroid/os/Bundle;'; Binder='Landroid/os/IBinder;'; Intent='Landroid/content/Intent;'; Uri='Landroid/net/Uri;'; String='Ljava/lang/String;'
    V='V'; I='I'
    def m(c,n,r,*p): return (c,n,r,p)
    ctor=m(ACT,'<init>',V); on=m(ACT,'onCreate',V,Bundle)
    sc=m(Activity,'<init>',V); so=m(Activity,'onCreate',V,Bundle)
    parse=m(Uri,'parse',Uri,String); ic=m(Intent,'<init>',V,String,Uri)
    bc=m(Bundle,'<init>',V); pb=m(Bundle,'putBinder',V,String,Binder)
    pe=m(Intent,'putExtras',Intent,Bundle); pex=m(Intent,'putExtra',Intent,String,I)
    start=m(Activity,'startActivity',V,Intent); finish=m(Activity,'finish',V)
    methods=[ctor,on,sc,so,parse,ic,bc,pb,pe,pex,start,finish]
    protos=set((r,p) for _,_,r,p in methods)
    def shorty(r,p): return ''.join('L' if x.startswith('L') else x for x in (r,)+p)
    types=sorted(set(x for c,n,r,p in methods for x in (c,r)+p))
    session='android.support.customtabs.extra.SESSION'; toolbar='android.support.customtabs.extra.TOOLBAR_COLOR'; view='android.intent.action.VIEW'
    strings=sorted(set(types+[n for c,n,r,p in methods]+[shorty(r,p) for r,p in protos]+[URL,session,toolbar,view,'MainActivity.java']))
    si={x:i for i,x in enumerate(strings)}; ti={x:i for i,x in enumerate(types)}
    protos=sorted(protos,key=lambda rp:(ti[rp[0]],tuple(ti[x] for x in rp[1]))); pi={x:i for i,x in enumerate(protos)}
    methods.sort(key=lambda a:(ti[a[0]],si[a[1]],pi[(a[2],a[3])]))
    mi={x:i for i,x in enumerate(methods)}
    string_off=112; type_off=string_off+4*len(strings); proto_off=type_off+4*len(types); method_off=proto_off+12*len(protos); class_off=method_off+8*len(methods); data_off=class_off+32
    data=bytearray(); maps=[(0,1,0),(1,len(strings),string_off),(2,len(types),type_off),(3,len(protos),proto_off),(5,len(methods),method_off),(6,1,class_off)]
    def off(): return data_off+len(data)
    def align(): data.extend(b'\0'*(-off()%4))
    paramoffs={}; first=off()
    for p in sorted(set(p for r,p in protos if p)):
        align(); paramoffs[p]=off(); data.extend(U(len(p))+H(*(ti[x] for x in p)))
    if paramoffs: maps.append((0x1001,len(paramoffs),first))
    def invoke(op,method,*regs):
        a=list(regs)+[0]*5; return [op|(a[4]<<8)|(len(regs)<<12),mi[method],a[0]|a[1]<<4|a[2]<<8|a[3]<<12]
    def cs(reg,x): return [0x1a|reg<<8,si[x]]
    def new(reg,x): return [0x22|reg<<8,ti[x]]
    init=invoke(0x70,sc,0)+[0x0e]
    code=invoke(0x6f,so,5,6)+cs(0,URL)+invoke(0x71,parse,0)+[0x0c]+new(1,Intent)+cs(2,view)+invoke(0x70,ic,1,2,0)+new(2,Bundle)+invoke(0x70,bc,2)+cs(3,session)+[0x12|4<<8]+invoke(0x6e,pb,2,3,4)+invoke(0x6e,pe,1,2)+cs(2,toolbar)+[0x14|3<<8,0x46d9,0xff59]+invoke(0x6e,pex,1,2,3)+invoke(0x6e,start,5,1)+invoke(0x6e,finish,5)+[0x0e]
    def codeitem(regs,ins,outs,units):
        align(); pos=off(); data.extend(H(regs,ins,outs,0)+U(0,len(units))+H(*units)); return pos
    c0=codeitem(1,1,1,init); c1=codeitem(7,2,3,code)
    maps.append((0x2001,2,c0)); classdata=off()
    data.extend(b''.join(leb(x) for x in [0,0,1,1,mi[ctor],0x10001,c0,mi[on],4,c1])); maps.append((0x2000,1,classdata))
    stringdata=off(); string_offsets=[]
    for x in strings:
        string_offsets.append(off()); data.extend(leb(len(x))+x.encode()+b'\0')
    maps.append((0x2002,len(strings),stringdata)); align(); mapoff=off(); maps.append((0x1000,1,mapoff)); maps.sort(key=lambda x:x[2]); data.extend(U(len(maps)))
    for t,n,o in maps: data.extend(H(t,0)+U(n,o))
    table=U(*string_offsets)+U(*(si[x] for x in types))+b''.join(U(si[shorty(r,p)],ti[r],paramoffs.get(p,0)) for r,p in protos)+b''.join(H(ti[c],pi[(r,p)])+U(si[n]) for c,n,r,p in methods)+U(ti[ACT],0x11,ti[Activity],0,si['MainActivity.java'],0,classdata,0)
    hdr=b'dex\n035\0'+bytes(24)+U(data_off+len(data),112,0x12345678,0,0,mapoff,len(strings),string_off,len(types),type_off,len(protos),proto_off,0,0,len(methods),method_off,1,class_off,len(data),data_off)
    assert len(hdr)==112 and len(hdr+table)==data_off
    out=bytearray(hdr+table+data); out[12:32]=h.sha1(out[32:]).digest(); out[8:12]=U(zlib.adler32(out[12:])&0xffffffff); return bytes(out)
def b64(b): return base64.b64encode(h.sha256(b).digest())
def keypair():
    kp=P/'signing-key.pem'; cp=P/'signing-cert.pem'
    if kp.exists(): return serialization.load_pem_private_key(kp.read_bytes(),password=None),x509.load_pem_x509_certificate(cp.read_bytes())
    key=rsa.generate_private_key(public_exponent=65537,key_size=2048); name=x509.Name([x509.NameAttribute(NameOID.COMMON_NAME,'CareerPilot Mobile')])
    now=datetime.datetime.now(datetime.timezone.utc)
    cert=x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key()).serial_number(x509.random_serial_number()).not_valid_before(now-datetime.timedelta(days=30)).not_valid_after(now+datetime.timedelta(days=365*30)).sign(key,hashes.SHA256())
    kp.write_bytes(key.private_bytes(serialization.Encoding.PEM,serialization.PrivateFormat.PKCS8,serialization.NoEncryption())); os.chmod(kp,0o600); cp.write_bytes(cert.public_bytes(serialization.Encoding.PEM)); return key,cert
def lp(b): return U(len(b))+b
def content_digest(sections):
    ds=[]
    for sec in sections:
        for i in range(0,len(sec),1048576):
            c=sec[i:i+1048576]; ds.append(h.sha256(b'\xa5'+U(len(c))+c).digest())
    return h.sha256(b'\x5a'+U(len(ds))+b''.join(ds)).digest()
def build():
    files={'AndroidManifest.xml':manifest(),'classes.dex':dex(),'resources.arsc':res(),'res/drawable/careerpilot.png':icon()}
    key,cert=keypair()
    sections={n:b'Name: '+n.encode()+b'\r\nSHA-256-Digest: '+b64(b)+b'\r\n\r\n' for n,b in files.items()}
    mf=b'Manifest-Version: 1.0\r\nCreated-By: CareerPilot\r\n\r\n'+b''.join(sections.values())
    sf=b'Signature-Version: 1.0\r\nCreated-By: CareerPilot\r\nSHA-256-Digest-Manifest: '+b64(mf)+b'\r\nX-Android-APK-Signed: 2\r\n\r\n'+b''.join(b'Name: '+n.encode()+b'\r\nSHA-256-Digest: '+b64(b)+b'\r\n\r\n' for n,b in sections.items())
    sig=pkcs7.PKCS7SignatureBuilder().set_data(sf).add_signer(cert,key,hashes.SHA256()).sign(serialization.Encoding.DER,[pkcs7.PKCS7Options.DetachedSignature,pkcs7.PKCS7Options.Binary])
    files.update({'META-INF/MANIFEST.MF':mf,'META-INF/CERT.SF':sf,'META-INF/CERT.RSA':sig})
    buf=io.BytesIO()
    with zipfile.ZipFile(buf,'w',compression=zipfile.ZIP_STORED) as z:
        for n,b in files.items():
            zi=zipfile.ZipInfo(n,(2026,12,20,0,0,0)); zi.compress_type=zipfile.ZIP_STORED
            base=buf.tell()+30+len(n.encode()); p=(-base)%4
            if p: zi.extra=H(0xd935,p)+bytes(p)
            z.writestr(zi,b)
    raw=buf.getvalue(); e=raw.rfind(b'PK\x05\x06'); cd=s.unpack_from('<I',raw,e+16)[0]
    digest=content_digest([raw[:cd],raw[cd:e],raw[e:]])
    alg=0x0103; der=cert.public_bytes(serialization.Encoding.DER); pub=key.public_key().public_bytes(serialization.Encoding.DER,serialization.PublicFormat.SubjectPublicKeyInfo)
    signed=lp(lp(U(alg)+lp(digest)))+lp(lp(der))+lp(b'')
    signed_sig=key.sign(signed,padding.PKCS1v15(),hashes.SHA256())
    signer=lp(signed)+lp(lp(U(alg)+lp(signed_sig)))+lp(pub)
    v2=lp(lp(signer)); pair=s.pack('<Q',4+len(v2))+U(0x7109871a)+v2
    size=len(pair)+24; block=s.pack('<Q',size)+pair+s.pack('<Q',size)+b'APK Sig Block 42'
    end=bytearray(raw[e:]); end[16:20]=U(cd+len(block))
    OUT.write_bytes(raw[:cd]+block+raw[cd:e]+end)
    print(OUT,OUT.stat().st_size)
if __name__=='__main__': build()
