from pathlib import Path
from struct import unpack_from as un
from zipfile import ZipFile
from hashlib import sha1,sha256
from zlib import adler32
from cryptography import x509
from cryptography.hazmat.primitives import serialization,hashes
from cryptography.hazmat.primitives.asymmetric import padding
import base64,io,subprocess,tempfile
from PIL import Image
p=Path(__file__).resolve().parent.parent/'CareerPilot.apk'
a=p.read_bytes(); e=a.rfind(b'PK\x05\x06')
cd=un('<I',a,e+16)[0]
assert a[cd-16:cd]==b'APK Sig Block 42'
size=un('<Q',a,cd-24)[0]; start=cd-size-8
assert un('<Q',a,start)[0]==size
pairsize,scheme=un('<QI',a,start+8); assert scheme==0x7109871a and pairsize==size-32
def lp(b):
    n=un('<I',b)[0]; assert len(b)>=4+n; return b[4:4+n],b[4+n:]
seq,rest=lp(a[start+20:cd-24]); assert not rest
signer,rest=lp(seq); assert not rest
signed, rest=lp(signer); sigs,rest=lp(rest); pub,rest=lp(rest); assert not rest
sigrec,rest=lp(sigs); assert not rest
alg=un('<I',sigrec)[0]; sig,rest=lp(sigrec[4:]); assert alg==0x103 and not rest
digests,rest=lp(signed); certs,rest=lp(rest); attrs,rest=lp(rest); assert not rest and not attrs
certder,rest=lp(certs); assert not rest
cert=x509.load_der_x509_certificate(certder)
assert cert.public_key().public_bytes(serialization.Encoding.DER,serialization.PublicFormat.SubjectPublicKeyInfo)==pub
cert.public_key().verify(sig,signed,padding.PKCS1v15(),hashes.SHA256())
drec,rest=lp(digests); assert not rest and un('<I',drec)[0]==alg
d,rest=lp(drec[4:]); assert not rest
end=bytearray(a[e:]); end[16:20]=start.to_bytes(4,'little')
chunks=[]
for section in [a[:start],a[cd:e],end]:
    for i in range(0,len(section),1048576):
        c=section[i:i+1048576]; chunks.append(sha256(b'\xa5'+len(c).to_bytes(4,'little')+c).digest())
assert d==sha256(b'\x5a'+len(chunks).to_bytes(4,'little')+b''.join(chunks)).digest()
print('PASS: APK v2 RSA certificate signature and content digests')
with ZipFile(p) as z:
    assert z.testzip() is None
    for f in z.infolist():
        n,x=un('<HH',a,f.header_offset+26)
        assert (f.header_offset+30+n+x)%4==0
    print('PASS: all ZIP entries readable and aligned')
    b=z.read('classes.dex')
    assert b[:8]==b'dex\n035\0' and b[12:32]==sha1(b[32:]).digest() and un('<I',b,8)[0]==adler32(b[12:])&0xffffffff
    fields=un('<20I',b,32)
    assert fields[0]==len(b) and fields[1]==112
    mapoff=fields[5]; nmap=un('<I',b,mapoff)[0]; maps=[un('<HHII',b,mapoff+4+i*12) for i in range(nmap)]
    assert [x[3] for x in maps]==sorted(x[3] for x in maps) and all(0<=x[3]<len(b) for x in maps)
    assert b'https://careerpilot-job-workspace.arcaneledge1024.chatgpt.site/' in b
    assert b'android.support.customtabs.extra.SESSION' in b
    print('PASS: DEX header, checksum, map and destination')
    xml=z.read('AndroidManifest.xml')
    assert un('<HHI',xml)==(3,8,len(xml))
    def readpool(data,off):
        typ,hs,size,cnt,styles,flags,st,sty=un('<HHIIIIII',data,off)
        assert typ==1 and hs==28 and flags&0x100
        strings=[]
        for i in range(cnt):
            at=off+st+un('<I',data,off+28+4*i)[0]
            length=data[at+1]; assert data[at+2+length]==0
            strings.append(data[at+2:at+2+length].decode())
        return strings,size
    strings,poolsize=readpool(xml,8)
    pos=8+poolsize; stack=[]; elements=[]; no=0xffffffff
    while pos<len(xml):
        t,hs,sz=un('<HHI',xml,pos); assert sz>=hs and pos+sz<=len(xml)
        if t==0x102:
            ns,name,ast,asz,ac=un('<IIHHH',xml,pos+16); attrs={}
            for i in range(ac):
                at=pos+16+ast+asz*i; an,ak,ar,vs,vr,vt,val=un('<IIIHBBI',xml,at)
                attrs[strings[ak]]=strings[val] if vt==3 else val
            tag=strings[name]; stack.append(tag); elements.append((tag,attrs))
        elif t==0x103: assert stack.pop()==strings[un('<I',xml,pos+20)[0]]
        pos+=sz
    assert not stack
    assert dict(elements)['manifest']['package']=='com.careerpilot.mobile'
    assert dict(elements)['application']['label']=='CareerPilot'
    assert dict(elements)['activity']['exported']==0xffffffff
    assert dict(elements)['uses-sdk']=={'minSdkVersion':24,'targetSdkVersion':35}
    assert not any(t=='uses-permission' for t,_ in elements)
    print('PASS: Android manifest tree, launcher, SDK levels and no permissions')
    r=z.read('resources.arsc'); assert un('<HHII',r)==(2,12,len(r),1)
    gp,gpsz=readpool(r,12); assert gp==['res/drawable/careerpilot.png']
    po=12+gpsz; assert un('<HHII',r,po)==(0x200,288,len(r)-po,0x7f)
    Image.open(io.BytesIO(z.read(gp[0]))).verify()
    print('PASS: resource table and launcher icon PNG')
    mf=z.read('META-INF/MANIFEST.MF'); sf=z.read('META-INF/CERT.SF')
    for section in mf.split(b'\r\n\r\n')[1:]:
        if not section: continue
        name,digest=section.split(b'\r\n'); name=name[6:].decode()
        assert digest[16:]==base64.b64encode(sha256(z.read(name)).digest())
    assert b'SHA-256-Digest-Manifest: '+base64.b64encode(sha256(mf).digest()) in sf
    with tempfile.TemporaryDirectory() as tmp:
        for n in ['CERT.SF','CERT.RSA']: Path(tmp,n).write_bytes(z.read('META-INF/'+n))
        subprocess.run(['openssl','cms','-verify','-binary','-inform','DER','-in',tmp+'/CERT.RSA','-content',tmp+'/CERT.SF','-noverify','-out','/dev/null'],check=True)
    print('PASS: v1 manifest content hashes and detached CMS signature')
print('Verification complete (no physical device installation test).')
