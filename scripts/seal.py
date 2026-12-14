"""Seal complete, unmodified ZIP member ranges for static hosting. Keep VAULT_KEY outside Git."""
from pathlib import Path
from zipfile import ZipFile
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
import os,sys,hashlib,hmac,json,secrets
root=Path(__file__).resolve().parents[1]
dest=root/'public'/'vault'
dest.mkdir(parents=True,exist_ok=True)
src=Path(sys.argv[1])
key=bytes.fromhex(os.environ['VAULT_KEY'])
assert len(key)==32
sha=lambda b:hashlib.sha256(b).hexdigest()
def seal(code,plain):
    sk=hmac.digest(key,('deck-v1/'+code).encode(),'sha256')
    nonce=secrets.token_bytes(12)
    encrypted=nonce+AESGCM(sk).encrypt(nonce,plain,code.encode())
    assert AESGCM(sk).decrypt(encrypted[:12],encrypted[12:],code.encode())==plain
    names=[]
    for i in range(0,len(encrypted),1200000):
        data=encrypted[i:i+1200000];path=sha(data)[:32]+'.bin'
        (dest/path).write_bytes(data);names.append(path)
    return {'code':code,'parts':names,'length':len(plain),'digest':sha(plain)}
out={}
b=(src/'Abrar-51-Lessons.zip').read_bytes()
with ZipFile(src/'Abrar-51-Lessons.zip') as z:
    seq=z.infolist()
    assert len(seq)==52 and seq[0].header_offset==0
    for n,f in enumerate(seq):
        assert f.compress_type==8
        code=str(n).zfill(2)
        assert f.filename==('00-Start.pptx' if n==0 else 'Abrar-'+code+'.pptx')
        end=seq[n+1].header_offset if n+1<len(seq) else len(b)
        out[code]=seal(code,b[f.header_offset:end])|dict(file=f.filename,size=f.file_size,sha256=sha(z.read(f)),compressed=f.compress_size)
out['all']=seal('all',(src/'Abrar-All-Interactive.pptx').read_bytes())|dict(file='Abrar-All-Interactive.pptx')
out['zip']={'file':'Abrar-51-Lessons.zip','length':len(b),'digest':sha(b)}
(root/'server'/'manifest.json').write_text(json.dumps(out,indent=2))
print(len(out),'records',sum(len(o.get('parts',[])) for o in out.values()),'pieces')
