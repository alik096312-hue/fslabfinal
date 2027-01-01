from pathlib import Path
import hashlib,sys,zipfile,re
dest=Path(sys.argv[1] if len(sys.argv)>1 else '../241889.zip').absolute()
exclude={'.git','dist','public','node_modules','exports','coverage','__pycache__','.env'}
files=sorted(f for f in Path('.').rglob('*') if f.is_file() and not exclude.intersection(f.parts) and not f.is_symlink() and not re.search(r'\.sqlite|\.zip$|\.log$|\.env|\.pem$|\.key$|\.dump$|MANIFEST.sha256',str(f)))
secrets=[l.split('=',1)[1].encode() for l in Path('.env').read_text().splitlines() if '=' in l] if Path('.env').exists() else []
lines=[]
for f in files:
 b=f.read_bytes()
 assert not any(s in b for s in secrets if len(s)>20) and not re.search(rb'eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]+\.',b),f
 lines.append(hashlib.sha256(b).hexdigest()+'  '+str(f))
manifest=Path('MANIFEST.sha256')
manifest.write_text('\n'.join(lines)+'\n')
with zipfile.ZipFile(dest,'w',zipfile.ZIP_DEFLATED) as z:
 for f in files+[manifest]:z.write(f)
with zipfile.ZipFile(dest) as z:
 assert not z.testzip()
 print(dest,len(z.namelist()),dest.stat().st_size,'bytes',hashlib.sha256(dest.read_bytes()).hexdigest())
