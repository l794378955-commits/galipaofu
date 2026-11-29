"""Browser acceptance against the isolated QA server, using real private media copies."""
from pathlib import Path
from datetime import date, timedelta
import json, sys, subprocess, time
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'_analysis/qa/evidence';OUT.mkdir(exist_ok=True)
subprocess.run(['node','scripts/reset-qa.mjs'],cwd=ROOT,check=True)
PASS=[];ERRORS=[];FAILURES=[]
def mark(name):PASS.append(name);print('PASS',name,flush=True)
def saved(page):
 expect(page.locator('.work-fieldset')).not_to_be_disabled() if page.locator('.work-fieldset').count() else None
 expect(page.locator('.sync-status')).not_to_contain_text('保存中')
 page.wait_for_timeout(150)
def wait_js(page, expression, timeout=20000):
 end=time.monotonic()+timeout/1000
 while time.monotonic()<end:
  if page.evaluate(expression): return
  time.sleep(.05)
 raise AssertionError('Timed out: '+expression)
def nav(page, label):
 page.locator('.mobile-tabbar' if page.locator('.mobile-tabbar').is_visible() else '.desktop-nav').get_by_role('button',name=label,exact=True).click()
def login(browser,username,width,height):
 ctx=browser.new_context(viewport={'width':width,'height':height});p=ctx.new_page()
 p.on('pageerror',lambda e:ERRORS.append(str(e)))
 p.goto('http://127.0.0.1:8790/',wait_until='networkidle');p.get_by_label('账号',exact=True).fill(username);p.get_by_label('密码',exact=True).fill(json.loads((ROOT/'_analysis/qa/access.json').read_text())['password']);p.get_by_role('button',name='登录工作台').click();p.wait_for_selector('.portal-main');return p
with sync_playwright() as pw:
 b=pw.chromium.launch();owner=login(b,'qa-owner',1440,900);sitter=login(b,'qa-sitter',390,844)
 try:
  assert sitter.get_by_role('button',name='主人管理',exact=True).count()==0
  assert sitter.request.get('http://127.0.0.1:8790/api/export').status==403
  mark('roles: sitter has no owner controls and API refuses owner export')
  seed=owner.request.get('http://127.0.0.1:8790/api/state').json()['store'];first=seed['visits'][0]['date']
  confirmed=json.loads((ROOT/'private-data/household-seed.json').read_text(encoding='utf8'))['visits']
  assert [v['date'] for v in seed['visits']]==[v['date'] for v in confirmed]
  mark('actual household dates match the 14 confirmed dates')
  for w,h in [(320,740),(390,844),(768,1024),(1440,900)]:
   owner.set_viewport_size({'width':w,'height':h})
   for tab,label in [('today','今日任务'),('calendar','日历排班'),('guide','指南设备'),('admin','主人管理')]:
    nav(owner,label);owner.wait_for_timeout(100);assert not owner.evaluate('document.documentElement.scrollWidth>innerWidth'),f'overflow {w} {tab}'
    owner.screenshot(path=str(OUT/f'{w}-{tab}.png'),full_page=False)
  owner.set_viewport_size({'width':1440,'height':900});mark('320, 390, 768, 1440: all four views without horizontal overflow')
  nav(owner,'主人管理')
  owner.get_by_label('首页通知',exact=False).fill('QA：多设备更新已送达')
  owner.get_by_role('button',name='保存管理更改').click();expect(owner.get_by_text('更改已保存到服务端。',exact=True)).to_be_visible()
  expect(sitter.get_by_text('QA：多设备更新已送达',exact=True)).to_be_visible(timeout=8000)
  mark('owner notice saved and pushed to separate sitter browser context')
  extra=(date.fromisoformat(first)+timedelta(days=2)).isoformat()
  owner.get_by_label('新增日期',exact=True).fill(extra);owner.get_by_label('类型',exact=False).select_option('check');owner.get_by_role('button',name='新增上门日期',exact=True).click();owner.get_by_role('button',name='保存管理更改').click();expect(owner.get_by_text('更改已保存到服务端。',exact=True)).to_be_visible()
  nav(sitter,'日历排班');expect(sitter.locator('.calendar-card')).to_have_count(15);sitter.locator('.calendar-card').filter(has_text=extra).click();expect(sitter.get_by_text('临时检查 ·',exact=False).first).to_be_visible();assert sitter.locator('.task-check').count()==3
  mark('temporary check visit added through UI; safe reduced checklist reaches sitter')
  row=owner.locator('.admin-visit-list > details').filter(has=owner.locator('summary').filter(has_text=extra)).first
  row.locator('summary').first.click();owner.once('dialog',lambda d:d.accept());row.get_by_role('button',name='删除此上门日期').click();owner.get_by_role('button',name='保存管理更改').click();expect(owner.get_by_text('更改已保存到服务端。',exact=True)).to_be_visible();nav(sitter,'日历排班');expect(sitter.locator('.calendar-card')).to_have_count(14)
  row=owner.locator('.admin-visit-list > details').first;row.locator('summary').first.click();row.get_by_label('扫拖安排',exact=False).select_option('B_WHOLE_SWEEP');moved=(date.fromisoformat(first)+timedelta(days=1)).isoformat();row.get_by_label('上门日期',exact=True).fill(moved);owner.get_by_role('button',name='保存管理更改').click();expect(owner.get_by_text('更改已保存到服务端。',exact=True)).to_be_visible();expect(sitter.locator('.calendar-card').filter(has_text=moved)).to_have_count(1);sitter.locator('.calendar-card').filter(has_text=moved).click();expect(sitter.get_by_text('B类：换回扫地 → 全屋扫地',exact=True).first).to_be_visible();assert sitter.locator('button[aria-label^="完成 云鲸 B类"]').count()==1
  mark('visit deleted, date changed, and A/B switched through owner UI with live sync')
  # Litter: two independent confirmations, including invalidation after revocation.
  litter=sitter.locator('button[aria-label^="完成 小佩猫砂盆"]');sitter.get_by_label('本次补充了猫砂',exact=False).check();saved(sitter);litter.click();expect(sitter.locator('.blocking-toast')).to_contain_text('双击OK')
  sitter.get_by_role('button',name='点击确认：已连续双击物理 OK 键',exact=True).click();saved(sitter);litter.click();expect(sitter.locator('.blocking-toast')).to_contain_text('正常复位');sitter.get_by_label('已检查设备正常复位',exact=False).check();saved(sitter);litter.click();saved(sitter);expect(litter).to_have_attribute('aria-pressed','true')
  sitter.get_by_role('button',name='✓ 已确认双击 OK 键（正在平整）',exact=True).click();saved(sitter);expect(litter).to_have_attribute('aria-pressed','false')
  mark('litter double OK plus reset forced; revocation clears completed task')
  # Lock gate and revocation.
  door=sitter.locator('button[aria-label^="完成 离开前检查"]');door.click();expect(sitter.locator('.blocking-toast')).to_contain_text('推拉');lock=sitter.get_by_label('强制检查：已大力关上大门',exact=False);lock.check();saved(sitter);door.click();saved(sitter);expect(door).to_have_attribute('aria-pressed','true');lock.uncheck();saved(sitter);expect(door).to_have_attribute('aria-pressed','false');mark('door lock forced and revoked confirmation clears task')
  # Video real browser decode + play + captions.
  litter_article=litter.locator('xpath=ancestor::article');litter_article.locator('.media-slot-group > summary').click();litter_article.get_by_role('button',name='加载视频 双击 OK 按键特写',exact=True).click();video=litter_article.locator('video');video.evaluate('(v)=>v.load()');wait_js(sitter, 'document.querySelector("video").readyState>=2',timeout=20000);video.evaluate('(v)=>v.play()');sitter.wait_for_timeout(800);assert video.evaluate('(v)=>v.currentTime>0&&!v.paused');video.evaluate('(v)=>v.pause()');wait_js(sitter, 'document.querySelector("video track").readyState===2',timeout=10000);assert video.evaluate('(v)=>v.textTracks[0].cues.length>0');sitter.screenshot(path=str(OUT/'mobile-critical-video.png'));mark('real private double-OK video decodes, plays and loads Chinese caption cues')
  media=owner.request.get('http://127.0.0.1:8790/api/state').json()['store']['media'];clips=[m for m in media.values() if m['kind']=='video' and m['status']=='ready']
  for m in clips:
   ok=owner.evaluate('''async u=>{const v=document.createElement('video');v.preload='metadata';v.src=u;return await new Promise(resolve=>{let t=setTimeout(()=>resolve(false),10000);v.onloadedmetadata=()=>{clearTimeout(t);resolve(v.duration>0&&v.videoWidth>0);v.src='';};v.onerror=()=>{clearTimeout(t);resolve(false);};})}''',m['url'])
   assert ok,m['title']
  mark(f'all {len(clips)} real private teaching videos load metadata in Chromium')
  # Water record + actual photo upload.
  sitter.get_by_role('button',name='展开 检查饮水量与正常出水',exact=True).click();sitter.get_by_label('补水前剩余水量',exact=False).fill('约半槽（QA测试）');sitter.get_by_label('补水前剩余水量',exact=False).press('Tab');saved(sitter);sitter.get_by_label('首次补水前照片（必需）',exact=True).set_input_files(str(ROOT/'private-media/pdf-6-59.jpg'));expect(sitter.get_by_text('补水前照片已保存',exact=True)).to_be_visible(timeout=10000);saved(sitter)
  water=sitter.locator('button[aria-label^="完成 检查饮水量"]');water.click();saved(sitter);expect(water).to_have_attribute('aria-pressed','true');mark('first water amount and real photo upload required and saved')
  sitter.get_by_label('异常描述',exact=True).fill('QA：角落已清理，需主人复查');sitter.get_by_role('button',name='添加',exact=True).click();saved(sitter);sitter.get_by_label('现场记录 / 延期原因',exact=False).fill('QA：设备任务待协调');sitter.get_by_label('现场记录 / 延期原因',exact=False).press('Tab');saved(sitter);sitter.get_by_role('button',name='记录延期 / 未完成',exact=True).click();saved(sitter);expect(sitter.get_by_text('状态：已记录延期',exact=False)).to_be_visible();sitter.reload();sitter.wait_for_selector('.portal-main');nav(sitter,'日历排班');sitter.locator('.calendar-card').filter(has_text=moved).click();expect(sitter.get_by_text('QA：角落已清理，需主人复查',exact=False)).to_be_visible();mark('issue and deferred feedback persist after full reload and sync to owner')
  # Owner resolves issue with a server-only operation.
  nav(owner,'主人管理');review=owner.get_by_role('heading',name='完成状态、延期与异常处理').locator('xpath=..');review.locator('details').first.locator('summary').click();review.get_by_label('处理结果',exact=False).first.fill('QA：已联系并核对');review.get_by_label('处理结果',exact=False).first.press('Tab');expect(review.get_by_text('已处理：QA：已联系并核对',exact=True)).to_be_visible();mark('owner reviews and resolves sitter issue through admin UI')
  # B robot cannot complete until floor + physical module confirmed.
  robot=sitter.locator('button[aria-label^="完成 云鲸 B类"]');robot.click();expect(sitter.locator('.blocking-toast')).to_contain_text('地面');sitter.get_by_label('已确认客厅地面无猫吐物',exact=False).check();saved(sitter);robot.click();expect(sitter.locator('.blocking-toast')).to_contain_text('扫地模块');sitter.get_by_label('本次离开前实际安装模块',exact=False).select_option('sweep');saved(sitter);sitter.get_by_label('已确认客厅地面无猫吐物',exact=False).check();saved(sitter);robot.click();saved(sitter);expect(robot).to_have_attribute('aria-pressed','true');mark('B robot requires floor safety and actual sweep module')
  # Remote request -> owner sees in another context. (B action owner confirmation remains separate.)
  sitter.get_by_role('button',name='请求主人配合',exact=True).click();saved(sitter);owner.get_by_role('button',name='消息',exact=False).click();expect(owner.get_by_text('上门人员请求主人远程配合',exact=False)).to_be_visible();mark('remote startup request reaches owner message center without pretending robot ran')
  # Complete remaining genuine checkboxes and records.
  sitter.get_by_role('button',name='展开 确认两只猫安全并尽量梳毛',exact=True).click();sitter.get_by_label('咖喱',exact=False).select_option('done');saved(sitter);sitter.get_by_label('泡芙',exact=False).select_option('done');saved(sitter)
  sitter.get_by_role('button',name='点击确认：已连续双击物理 OK 键',exact=True).click();saved(sitter);sitter.get_by_role('button',name='展开 离开前检查与大门推拉锁紧',exact=True).click();sitter.get_by_label('强制检查：已大力关上大门',exact=False).check();saved(sitter)
  for btn in sitter.locator('.task-check').all():
   if btn.get_attribute('aria-pressed')!='true':btn.click();saved(sitter)
  assert sitter.locator('.task-check[aria-pressed="false"]').count()==0
  sitter.get_by_role('button',name='提交正常完成',exact=True).click();saved(sitter);expect(sitter.get_by_text('状态：已提交完成',exact=False)).to_be_visible();mark('normal completion succeeds only after all task and safety records pass')
  # Individual media replacement through owner UI, then repeat access checks.
  nav(owner,'主人管理');owner.get_by_label('素材位置',exact=False).select_option('img_cats_guide');owner.get_by_label('选择真实图片或视频',exact=True).set_input_files(str(ROOT/'private-media/pdf-6-59.jpg'));expect(owner.get_by_text('正在上传…',exact=True)).to_have_count(0,timeout=10000)
  state=owner.request.get('http://127.0.0.1:8790/api/state').json();assert state['store']['media']['img_cats_guide']['sourceHint']=='主人上传';assert pw.request.new_context().get('http://127.0.0.1:8790'+state['store']['media']['img_cats_guide']['url']).status==401
  mark('owner replacement upload works and its private URL denies anonymous access')
  # A collaboration pipeline; these are test confirmations, not real hardware commands.
  row=owner.locator('.admin-visit-list > details').first;row.locator('summary').first.click();row.get_by_label('扫拖安排',exact=False).select_option('A_LOCAL_MOP');owner.get_by_role('button',name='保存管理更改').click();expect(owner.get_by_text('更改已保存到服务端。',exact=True)).to_be_visible();expect(sitter.locator('button[aria-label^="完成 云鲸 A类"]')).to_have_count(1)
  sitter.get_by_label('本次离开前实际安装模块',exact=False).select_option('sweep');saved(sitter);sitter.get_by_label('已确认客厅地面无猫吐物',exact=False).check();saved(sitter);sitter.get_by_role('button',name='请求主人配合',exact=True).first.click();saved(sitter)
  row.get_by_role('button',name='查看已保存的本次进度',exact=True).click();owner.get_by_label('实际处理结果',exact=False).first.fill('QA模拟确认局部完成归位，未操控实物');owner.get_by_role('button',name='确认局部扫地完成且已归位',exact=True).click();saved(owner);expect(sitter.get_by_text('主人已记录处理结果',exact=True).first).to_be_visible()
  sitter.get_by_label('本次离开前实际安装模块',exact=False).select_option('mop');saved(sitter);expect(sitter.get_by_label('已确认客厅地面无猫吐物',exact=False)).not_to_be_checked();sitter.get_by_label('已确认客厅地面无猫吐物',exact=False).check();saved(sitter);sitter.get_by_role('button',name='请求主人配合',exact=True).nth(1).click();saved(sitter);a_robot=sitter.locator('button[aria-label^="完成 云鲸 A类"]');a_robot.click();saved(sitter);expect(a_robot).to_have_attribute('aria-pressed','true');mark('A local sweep owner confirmation -> mop module -> fresh floor check -> mop request; hardware simulated')
  assert not ERRORS,ERRORS;mark('no browser page errors during full acceptance')
 except Exception as e:
  FAILURES.append(str(e));sitter.screenshot(path=str(OUT/'failure-sitter.png'),full_page=True);owner.screenshot(path=str(OUT/'failure-owner.png'),full_page=True);raise
 finally:
  (OUT/'browser-results.json').write_text(json.dumps({'browser':b.version,'passed':PASS,'failures':FAILURES,'pageErrors':ERRORS},ensure_ascii=False,indent=2),encoding='utf8');b.close()
