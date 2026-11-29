"""Package tracked code plus private runtime derivatives, never source originals, sessions or credentials."""
from pathlib import Path
import subprocess,sys,shutil,zipfile,json,hashlib
ROOT=Path(__file__).resolve().parents[1]
OUT=Path(sys.argv[1]).resolve();OUT.mkdir(parents=True,exist_ok=True)
DEST=OUT/'cat-care-portal'
if DEST.exists():raise RuntimeError('Delivery directory already exists; review before replacing it.')
DEST.mkdir()
tracked=subprocess.check_output(['git','ls-files','-z'],cwd=ROOT).decode('utf8').split('\0')
paths=[ROOT/p for p in tracked if p]
paths+=list((ROOT/'dist').rglob('*'))
paths+=list((ROOT/'private-media').rglob('*'))
paths+=[ROOT/'private-data/household-seed.json']
manifest=[]
for p in paths:
 if not p.is_file():continue
 rel=p.relative_to(ROOT);dest=DEST/rel;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,dest)
 manifest.append({'file':rel.as_posix(),'bytes':dest.stat().st_size,'sha256':hashlib.sha256(dest.read_bytes()).hexdigest()})
for name in ['交付说明.md','管理员操作说明.md','后端与部署说明.md','测试与已知限制.md','待补充事项.md','真实素材清单.md']:
 p=OUT/name
 if p.exists():
  dest=DEST/'docs'/'delivery'/name;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,dest)
  manifest.append({'file':dest.relative_to(DEST).as_posix(),'bytes':dest.stat().st_size,'sha256':hashlib.sha256(dest.read_bytes()).hexdigest()})
(DEST/'DELIVERY-MANIFEST.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf8')
archive=OUT/'猫咪照护管理网页-完整私有运行包.zip'
with zipfile.ZipFile(archive,'x',zipfile.ZIP_DEFLATED,compresslevel=4) as z:
 for p in DEST.rglob('*'):
  if p.is_file():z.write(p,p.relative_to(OUT))
print(json.dumps({'directory':str(DEST),'archive':str(archive),'files':len(manifest),'archiveBytes':archive.stat().st_size},ensure_ascii=False))
