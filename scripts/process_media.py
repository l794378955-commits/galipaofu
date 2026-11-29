"""Idempotent private derivatives; originals are read only. Captions are verified summaries, not ASR quotes."""
from pathlib import Path
import subprocess, json, hashlib, shutil
from PIL import Image
ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path(r'D:\桌面文件\宠物喂养')
OUT = ROOT / 'private-media'
OUT.mkdir(exist_ok=True)
# Non-destructive contiguous excerpts. Source-timeline teaching points, relative subtitle offsets.
JOBS = [
 ('vid_litter_bag','猫砂盆.mp4',0,68,[(0,12,'从正前方拉出集便舱，更换垃圾袋。'),(12,54,'原装袋一层；透明足浴袋两层。请勿遮挡两侧红外传感器。'),(54,68,'喷雾用途尚待确认，不列为必做。')]),
 ('vid_litter_double_ok','猫砂盆.mp4',68,153,[(0,34,'打开顶盖补砂。最新要求：猫砂不得超过 MAX 线。'),(34,59,'补充猫砂后必须双击 OK 按键！'),(59,85,'确认屏幕出现「正在平整」，并检查设备正常复位。')]),
 ('vid_ok_closeup','猫砂盆.mp4',118.1,142.75,[(0,24.65,'补充猫砂后必须双击 OK 按键！确认平整及正常复位。')]),
 ('vid_narwal_dust','云鲸j1.MOV',0,109.2,[(0,58,'取出尘盒，倒掉灰尘和猫毛，用纸巾清理滤网。'),(58,109.2,'装回尘盒并放平把手，确认盖子扣紧。')]),
 ('vid_narwal_module','云鲸j1.MOV',109.2,210.5,[(0,29,'翻转机身，按实拍演示取下拖地模块，装上扫地模块。'),(29,101.3,'按实拍演示安装拖地模块；确认卡扣到位后放回基站。')]),
 ('vid_narwal_tanks','云鲸j1.MOV',210.5,296.12,[(0,19,'打开基站上盖：清水箱加水。'),(19,62,'污水倒入马桶，冲洗污水箱后装回。'),(62,85.62,'启动前实地确认地面安全，再联系主人远程启动。')]),
 ('vid_fountain_wash','清洗喂水器.mp4',34,146.2,[(0,38,'拆下水槽与内胆，倒掉旧水，冲洗滤槽和猫毛。'),(38,74,'装回时对准黑色卡槽。'),(74,112.2,'擦干底部后放回底座；确认正常出水。最新周期：每两次上门彻底清洗换水。')]),
 ('vid_feeder_food','清洗喂水器.mp4',0,34,[(0,34,'打开喂食器顶部卡扣补粮；少于一半时添加至八九分满。')]),
 ('vid_food_storage','猫粮.MOV',0,27.418,[(0,27.418,'储粮桶及盖子实拍参考。喂食器与储粮位置沿用原位。')]),
 ('vid_litter_location','猫砂位置.mp4',0,37.458,[(0,16,'先用架上猫砂，厕所内为备用。'),(16,37.458,'大袋内有椰子碗，用碗舀取；猫砂不得超过 MAX 线。')]),
 ('vid_vacuum_charge','两个吸尘器充电.mp4',0,92.329,[(0,38.4,'小型车载吸尘器：绿色正常档，红色较强档。'),(38.4,71.8,'大型追觅：长按开机，实拍建议使用二档。'),(71.8,92.329,'充电线收高，避免拖在地上。')]),
 ('vid_vacuum_clean','如何清理手持吸尘机.mp4',0,139.624,[(0,42.6,'按按钮取下尘杯，旋开并倒掉垃圾，用纸巾清理滤网。'),(42.6,95,'对准卡扣装回，确认扣紧。'),(95,139.624,'大型追觅清理大面积；小型车载吸尘器处理缝隙和死角。')])
]
def run(args):
 r=subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
 if r.returncode: raise RuntimeError(r.stderr.decode('utf8','replace')[-3000:])
def stamp(t):
 ms=round(t*1000); return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02}.{ms%1000:03}'
manifest=[]
for key,filename,start,end,captions in JOBS:
 dest=OUT/f'{key}.mp4'; dur=end-start
 if not dest.exists():
  filt="scale=w='min(960,iw)':h='min(960,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2,fps=25"
  # Camera itself provides the button close-up; retain full frame to keep the moving button visible.
  run(['ffmpeg','-y','-v','error','-ss',str(start),'-i',str(SOURCE/filename),'-t',str(dur),'-map','0:v:0','-map','0:a:0?','-vf',filt,'-c:v','libx264','-preset','fast','-crf','26','-threads','3','-pix_fmt','yuv420p','-c:a','aac','-b:a','80k','-af',f'afade=t=in:d=0.03,afade=t=out:st={max(0,dur-.03)}:d=0.03','-movflags','+faststart','-map_metadata','-1',str(dest)])
 vtt='WEBVTT\n\nNOTE 核实后的操作要点字幕，非逐字转录。最新书面要求优先于原视频旧口述。\n\n'
 for a,b,text in captions: vtt+=f'{stamp(a)} --> {stamp(min(b,dur))}\n{text}\n\n'
 (OUT/f'{key}.vtt').write_text(vtt,encoding='utf8')
 if not (OUT/f'{key}.jpg').exists(): run(['ffmpeg','-y','-v','error','-ss',str(min(20 if key=='vid_ok_closeup' else 6,dur-.1)),'-i',str(dest),'-frames:v','1','-q:v','3',str(OUT/f'{key}.jpg')])
 meta=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_format','-show_streams','-of','json',str(dest)]))
 v=next(s for s in meta['streams'] if s['codec_type']=='video')
 manifest.append({'id':key,'source':filename,'sourceStart':start,'sourceEnd':end,'duration':float(meta['format']['duration']),'bytes':dest.stat().st_size,'codec':v['codec_name'],'width':v['width'],'height':v['height'],'subtitleType':'verified instruction summary; not verbatim transcript'})
 print(key,'OK',flush=True)
pic=Image.open(SOURCE/'经常吐和拉的地方.jpg');pic.thumbnail((1200,1200));pic.convert('RGB').save(OUT/'img_vomit_corner.jpg',quality=85)
manifest.append({'id':'img_vomit_corner','source':'经常吐和拉的地方.jpg','bytes':(OUT/'img_vomit_corner.jpg').stat().st_size})
(OUT/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding='utf8')
print('FINISHED',sum(x['bytes'] for x in manifest),flush=True)
