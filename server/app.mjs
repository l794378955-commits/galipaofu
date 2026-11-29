import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve, extname, basename } from 'node:path';
import { randomBytes, createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { openDatabase, readState, writeState, audit, verifyUser } from './db.mjs';
import { buildTasksForVisit, createEmptyProgress, resolveVisit, gateError, sanitizeProgress, sortedVisits, todayMY } from '../src/domain.ts';
import { notify, reminderTick, deliverOutbox, calendarICS } from './reminders.mjs';

const hash=s=>createHash('sha256').update(s).digest('hex');
const MIME={'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.mp4':'video/mp4','.vtt':'text/vtt; charset=utf-8','.ico':'image/x-icon'};
const error=(message,status=400)=>Object.assign(new Error(message),{status});
const ensure=(condition,message,status=400)=>{if(!condition)throw error(message,status);};
const isObj=x=>x && typeof x==='object' && !Array.isArray(x);
const isText=(x,max=5000)=>typeof x==='string' && x.length<=max;
const date=x=>isText(x,10) && /^\d{4}-\d{2}-\d{2}$/.test(x) && !Number.isNaN(Date.parse(x+'T00:00:00Z')) && new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const strings=(x,max=1000)=>Array.isArray(x)&&x.length<=max&&x.every(i=>isText(i,500));
function validateTask(t){
 ensure(isObj(t)&&isText(t.id,100)&&/^[\w-]+$/.test(t.id)&&isText(t.title,200)&&t.title.trim()&&isText(t.summary)&&['entry','pets','devices','cleaning','exit'].includes(t.phase),'任务字段不完整。');
 ensure(['routine','extra','maintenance','critical'].includes(t.badgeKind)&&isText(t.badgeText,100)&&Array.isArray(t.steps)&&t.steps.length<=50&&t.steps.every(s=>isObj(s)&&isText(s.id,100)&&isText(s.text)&&(!s.warning||isText(s.warning))),'任务步骤无效。');
 ensure(strings(t.mediaIds)&&(!t.appliesToMode || (strings(t.appliesToMode)&&t.appliesToMode.every(m=>['A_LOCAL_MOP','B_WHOLE_SWEEP'].includes(m)))),'任务关联数据无效。');
}
export function validateConfig(s,previous){
 ensure(isObj(s)&&Array.isArray(s.visits)&&s.visits.length<=300,'排班格式无效。');
 const ids=new Set();
 for(const v of s.visits){
  ensure(isObj(v)&&isText(v.visitId,100)&&/^[\w-]+$/.test(v.visitId)&&!ids.has(v.visitId),'排班ID无效或重复。');ids.add(v.visitId);
  ensure(date(v.date)&&['A_LOCAL_MOP','B_WHOLE_SWEEP'].includes(v.cleanMode)&&['regular','check'].includes(v.kind||'regular')&&isText(v.recommendedWindow,300)&&(!v.customNotes||isText(v.customNotes)),'日期、时段或A/B模式无效。');
  ensure(isObj(v.maintenanceFlags)&&['washFountain','replaceFilter','refillLitterPlanned'].every(k=>typeof v.maintenanceFlags[k]==='boolean'),'维护开关无效。');
  ensure(!v.disabledTaskIds||strings(v.disabledTaskIds),'停用任务无效。');
  if(v.taskOverrides){ensure(isObj(v.taskOverrides),'单次任务无效。');for(const value of Object.values(v.taskOverrides)){ensure(isObj(value)&&Object.keys(value).every(k=>['title','summary','steps'].includes(k)),'单次任务不能覆盖安全机制。');if(value.title!==undefined)ensure(isText(value.title,200),'标题无效');if(value.summary!==undefined)ensure(isText(value.summary),'说明无效');if(value.steps!==undefined)ensure(Array.isArray(value.steps)&&value.steps.length<=50&&value.steps.every(x=>isText(x.id,100)&&isText(x.text)),'步骤无效');}}
 }
 ensure(Array.isArray(s.routineTasks)&&s.routineTasks.length<=100&&Array.isArray(s.customTasks)&&s.customTasks.length<=300,'任务列表无效。');
 const taskIds=new Set();for(const t of [...s.routineTasks,...s.customTasks]){validateTask(t);ensure(!taskIds.has(t.id),'任务ID重复');taskIds.add(t.id);if(t.visitId)ensure(ids.has(t.visitId),'临时任务排班不存在');}
 // Safety tasks and conditions cannot be removed or changed through CMS, including crafted API calls.
 for(const t of previous.routineTasks){if(t.safetyGate||['task-entry','task-cats','task-water'].includes(t.id)){const next=s.routineTasks.find(n=>n.id===t.id);ensure(next&&next.safetyGate===t.safetyGate&&JSON.stringify(next.appliesToMode)===JSON.stringify(t.appliesToMode),'必须保留核心巡检与安全任务。');}}
 ensure(isObj(s.settings),'维护设置无效');
 for(const k of ['waterEveryVisits','filterDays','litterDays'])ensure(Number.isInteger(s.settings[k])&&s.settings[k]>=1&&s.settings[k]<=90,'维护周期必须为1–90的整数。');
 for(const k of ['lastWaterDate','lastFilterDate','lastLitterDate'])ensure(s.settings[k]===''||date(s.settings[k]),'维护基准日期无效。');
 ensure(/^([01]\d|2[0-3]):[0-5]\d$/.test(s.settings.reminderTime)&&isText(s.settings.waterTopupRule)&&isText(s.settings.taurinePlan),'提醒时间或喂养配置无效。');
 ensure(['unknown','sweep','mop'].includes(s.settings.narwalModule)&&['unknown','idle','running','pending'].includes(s.settings.narwalState),'云鲸状态无效。');
 ensure(isText(s.temporaryNotice)&&Array.isArray(s.guides)&&s.guides.length<=30&&Array.isArray(s.cats)&&s.cats.length===2&&Array.isArray(s.supplies)&&s.supplies.length<=50&&strings(s.pendingItems),'内容配置无效');
 for(const g of s.guides)ensure(isText(g.id,100)&&isText(g.name,200)&&isText(g.model,300)&&isText(g.summary)&&(!g.criticalRule||isText(g.criticalRule))&&Array.isArray(g.sections)&&g.sections.length<=30&&g.sections.every(sec=>isText(sec.title,200)&&strings(sec.bullets,50)&&strings(sec.mediaIds)),'指南格式无效。');
 for(const c of s.cats)ensure(['cat-curry','cat-puff'].includes(c.id)&&isText(c.name,50)&&isText(c.breedDesc,200)&&isText(c.touchRule)&&strings(c.careNotes)&&isText(c.mediaId,100),'猫咪档案无效。');
 for(const l of s.supplies)ensure(isText(l.id,100)&&isText(l.zone,200)&&(!l.mediaIds||strings(l.mediaIds))&&Array.isArray(l.items)&&l.items.every(i=>isText(i.name,200)&&isText(i.detail)&&(!i.priorityNote||isText(i.priorityNote))),'物资格式无效。');
 // Uploaded media registry is managed by the upload endpoint, not arbitrary external URLs.
 return {...structuredClone(previous),visits:sortedVisits(s.visits),temporaryNotice:s.temporaryNotice,routineTasks:s.routineTasks,customTasks:s.customTasks,settings:s.settings,guides:s.guides,cats:s.cats,supplies:s.supplies,pendingItems:s.pendingItems};
}
function validateProgress(p){
 ensure(isObj(p)&&strings(p.completedTaskIds)&&strings(p.remoteConfirmedIds)&&Array.isArray(p.issues)&&p.issues.length<=300,'任务状态无效');
 for(const k of ['litterRefilledThisVisit','doubleOkConfirmed','litterResetConfirmed','doorLockConfirmed','narwalFloorConfirmed'])ensure(typeof p[k]==='boolean','安全确认无效');
 ensure(['in_progress','deferred','completed'].includes(p.status)&&isText(p.waterBefore,500)&&isText(p.notes)&&isText(p.groomingReason)&&isObj(p.grooming)&&['','done','skipped'].includes(p.grooming.curry)&&['','done','skipped'].includes(p.grooming.puff),'反馈字段无效');
 for(const i of p.issues)ensure(isObj(i)&&isText(i.id,100)&&isText(i.tag,300)&&isText(i.note)&&isText(i.createdAt,100),'异常记录无效');
 ensure(Array.isArray(p.attachments)&&p.attachments.length<=100,'附件无效');
}
const LOGIN_HTML=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>登录 · 咖喱与泡芙</title><style>body{background:#faf7f2;color:#1c221f;font:16px/1.7 "Microsoft YaHei",sans-serif;margin:0}main{max-width:390px;margin:12vh auto;padding:28px}small{color:#255e4f;font-weight:bold}h1{font-size:26px}label{display:block;margin:18px 0}input,button{font:inherit;box-sizing:border-box;width:100%;padding:12px;border:1px solid #cfc6b8;border-radius:8px}button{background:#255e4f;color:white;cursor:pointer}p{color:#5a635e}#error{color:#b91c1c}</style><main><small>CURRY & PUFF · PRIVATE HOME CARE</small><h1>咖喱与泡芙<br>私人照护工作台</h1><p>请使用主人提供的专属账号登录。<br>所有日期以马来西亚时间为准。</p><form><label>账号<input name="username" autocomplete="username" required maxlength="40"></label><label>密码<input name="password" type="password" autocomplete="current-password" required maxlength="200"></label><button>登录工作台</button><p id="error" role="alert"></p></form></main><script>document.querySelector('form').onsubmit=async e=>{e.preventDefault();const b=document.querySelector('button');b.disabled=true;try{const r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});const d=await r.json();if(!r.ok)throw Error(d.error);location.reload()}catch(e){document.querySelector('#error').textContent=e.message}finally{b.disabled=false}};</script></html>`;

export function createApp({db=openDatabase(),mediaDir=resolve('private-media'),distDir=resolve('dist')}={}){
 mkdirSync(mediaDir,{recursive:true});const listeners=new Set(),failures=new Map();
 const emit=()=>{for(const res of listeners)res.write('event: change\ndata: updated\n\n');};
 const send=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
 const notifyView=n=>({id:n.id,kind:n.kind,visitId:n.visit_id,message:n.message,createdAt:n.created_at,resolvedAt:n.resolved_at,delivery:n.delivery});
 const snapshot=(user)=>({...readState(db),user,notifications:db.prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT 150').all().map(notifyView),capabilities:{storage:'server_sqlite',sync:'sse_and_refresh',push:process.env.NOTIFICATION_WEBHOOK?'webhook_configured_unverified':'not_configured'}});
 const readBody=async(req,limit=2_000_000)=>{let size=0;const chunks=[];for await(const c of req){size+=c.length;if(size>limit)throw error('文件或请求过大',413);chunks.push(c);}return Buffer.concat(chunks);};
 const json=async req=>{ensure(req.headers['content-type']?.startsWith('application/json'),'需要JSON请求',415);try{return JSON.parse((await readBody(req)).toString('utf8'));}catch(e){if(e.status)throw e;throw error('JSON无效');}};
 const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store, private');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Frame-Options','DENY');res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');res.setHeader('X-Robots-Tag','noindex, nofollow');
  const production=process.env.NODE_ENV==='production';
  res.setHeader('Content-Security-Policy',`default-src 'self'; img-src 'self' blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; script-src 'self'${production?'':" 'unsafe-inline'"}; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`);
  try{
   const url=new URL(req.url,'http://localhost'),path=url.pathname,method=req.method;
   const expectedOrigin=process.env.PUBLIC_ORIGIN||`http://${req.headers.host}`;
   ensure(process.env.PUBLIC_ORIGIN || /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host||''),'主机未获允许，请配置PUBLIC_ORIGIN。',403);
   if(!['GET','HEAD'].includes(method))ensure(!req.headers.origin||req.headers.origin===expectedOrigin,'跨站请求被拒绝。',403);
   if(path==='/api/health'){send(res,200,{ok:true});return;}
   if(path==='/api/login'&&method==='POST'){
    const body=await json(req);ensure(isText(body.username,40)&&isText(body.password,200),'账号或密码格式无效');
    const key=hash(`${req.socket.remoteAddress}|${body.username}`),rec=failures.get(key);
    ensure(!rec||rec.expires<Date.now()||rec.count<10,'登录尝试过多，请15分钟后重试。',429);
    const user=verifyUser(db,body.username,body.password);
    if(!user){failures.set(key,{count:rec&&rec.expires>Date.now()?rec.count+1:1,expires:Date.now()+900000});if(failures.size>10000)failures.delete(failures.keys().next().value);throw error('账号或密码错误。',401);}
    failures.delete(key);db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());
    const token=randomBytes(32).toString('hex'),csrf=randomBytes(24).toString('hex');
    db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(hash(token),user.username,csrf,Date.now()+12*3600000);
    res.setHeader('Set-Cookie',`care_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200${production?'; Secure':''}`);audit(db,user.username,'login');send(res,200,{user});return;
   }
   const token=req.headers.cookie?.split(';').map(s=>s.trim()).find(s=>s.startsWith('care_session='))?.slice(13);
   const session=token && db.prepare('SELECT s.*,u.role FROM sessions s JOIN users u ON u.username=s.username WHERE s.token_hash=? AND s.expires>? AND u.active=1').get(hash(token),Date.now());
   if(!session){
    if(path==='/'&&method==='GET'){
     // The login page has no private data. Production login JS uses its own external endpoint.
     const body=production?LOGIN_HTML.replace(/<script>[\s\S]*<\/script>/,'<script src="/login.js"></script>'):LOGIN_HTML;
     res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(body);return;
    }
    if(path==='/login.js'&&method==='GET'){res.writeHead(200,{'Content-Type':'text/javascript'});res.end(LOGIN_HTML.match(/<script>([\s\S]*)<\/script>/)[1]);return;}
    throw error('请先登录。',401);
   }
   const user={username:session.username,role:session.role};
   if(!['GET','HEAD'].includes(method))ensure(typeof req.headers['x-csrf-token']==='string'&&req.headers['x-csrf-token'].length===session.csrf.length&&timingSafeEqual(Buffer.from(req.headers['x-csrf-token']),Buffer.from(session.csrf)),'登录安全校验失败，请刷新。',403);
   const owner=()=>ensure(user.role==='owner','仅主人可以执行此操作。',403);
   if(path==='/api/session'&&method==='GET'){send(res,200,{user,csrf:session.csrf});return;}
   if(path==='/api/logout'&&method==='POST'){db.prepare('DELETE FROM sessions WHERE token_hash=?').run(hash(token));res.setHeader('Set-Cookie',`care_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${production?'; Secure':''}`);send(res,200,{ok:true});return;}
   if(path==='/api/state'&&method==='GET'){reminderTick(db);send(res,200,snapshot(user));return;}
   if(path==='/api/events'&&method==='GET'){
    res.writeHead(200,{'Content-Type':'text/event-stream','Connection':'keep-alive','X-Accel-Buffering':'no'});res.write(': connected\n\n');listeners.add(res);
    const keep=setInterval(()=>{if(session.expires<Date.now()||!db.prepare('SELECT token_hash FROM sessions WHERE token_hash=?').get(hash(token))){res.end();return;}res.write(': keepalive\n\n');},20000);
    res.on('close',()=>{clearInterval(keep);listeners.delete(res);});return;
   }
   if(path==='/api/config'&&method==='PUT'){
    owner();const body=await json(req),old=readState(db);ensure(body.revision===old.revision,'其他设备已更新数据，请刷新后合并再保存。',409);
    const next=validateConfig(body.store,old.store);
    // A visit with recorded work is archived in progress, never silently rewritten as complete.
    for(const v of next.visits){
     const previous=next.progressByVisit[v.visitId];if(!previous)continue;
     const oldVisit=old.store.visits.find(x=>x.visitId===v.visitId);
     const explicitVisitChange=!oldVisit || ['date','cleanMode','kind','maintenanceFlags','taskOverrides','disabledTaskIds'].some(k=>JSON.stringify(v[k])!==JSON.stringify(oldVisit[k]));
     if(previous.status==='completed'&&!explicitVisitChange)continue;
     if(previous.status==='completed'){previous.status='in_progress';delete previous.taskSnapshot;delete previous.visitSnapshot;}
     next.progressByVisit[v.visitId]=sanitizeProgress(previous,v,next);
     if(explicitVisitChange || JSON.stringify(buildTasksForVisit(v,next))!==JSON.stringify(buildTasksForVisit(oldVisit||v,old.store))){
      next.progressByVisit[v.visitId]={...next.progressByVisit[v.visitId],status:'in_progress',completedAt:null,completedTaskIds:[],doubleOkConfirmed:false,litterResetConfirmed:false,doorLockConfirmed:false,narwalFloorConfirmed:false,remoteConfirmedIds:[]};
     }
    }
    writeState(db,next,old.revision);notify(db,'change',null,'主人更新了排班、任务或操作说明，请查看最新内容。',`change:${old.revision+1}`);audit(db,user.username,'config.update');reminderTick(db);emit();send(res,200,snapshot(user));return;
   }
   const progressMatch=path.match(/^\/api\/visits\/([\w-]+)\/progress$/);
   if(progressMatch&&method==='PATCH'){
    const id=progressMatch[1],body=await json(req),old=readState(db),visit=old.store.visits.find(v=>v.visitId===id);ensure(visit,'排班不存在。',404);
    const prev=old.store.progressByVisit[id]||createEmptyProgress();ensure((old.store.progressByVisit[id]?.updatedAt||null)===(body.expectedUpdatedAt||null),'此场上门已由其他设备修改，请刷新后重试。',409);
    validateProgress(body.progress);const p=body.progress;ensure(['unknown','sweep','mop'].includes(p.narwalModule),'实际模块状态无效');
    ensure(JSON.stringify(p.remoteConfirmedIds)===JSON.stringify(prev.remoteConfirmedIds),'主人远程处理确认只能由主人操作。',403);
    ensure(prev.issues.every(i=>p.issues.some(n=>n.id===i.id)),'已提交异常需保留，请补充说明而不是删除。');
    for(const i of p.issues){const oldIssue=prev.issues.find(x=>x.id===i.id);ensure((i.resolved||false)===(oldIssue?.resolved||false)&&(i.resolution||'')===(oldIssue?.resolution||''),'异常处理结果仅主人可修改。',403);}
    p.attachments=p.attachments.map(a=>{const row=db.prepare('SELECT * FROM uploads WHERE id=? AND visit_id=?').get(a.id,id);ensure(row,'附件不属于本次上门');return {id:row.id,name:row.original_name,category:row.category,url:`/api/media/${row.filename}`,kind:row.kind};});
    const tasks=buildTasksForVisit(visit,old.store),resolved=resolveVisit(visit,old.store);
    const clean=sanitizeProgress(p,visit,old.store);
    const newlyInvalid=p.completedTaskIds.filter(t=>!prev.completedTaskIds.includes(t)&&!clean.completedTaskIds.includes(t));
    ensure(!newlyInvalid.length,gateError(tasks.find(t=>t.id===newlyInvalid[0])||{},resolved,p)||'未知任务或安全检查未通过。',422);
    if(p.status==='completed'){ensure(tasks.every(t=>clean.completedTaskIds.includes(t.id)),'仍有未完成任务或安全检查，不得正常完成。',422);clean.completedAt=new Date().toISOString();}
    if(p.status==='deferred')ensure(p.notes.trim(),'延期需要填写原因。',422);
    clean.maintenanceCompletedDates={...prev.maintenanceCompletedDates};
    for(const taskId of ['task-filter','task-litter-replace','task-fountain-wash']){if(clean.completedTaskIds.includes(taskId)&&!prev.completedTaskIds.includes(taskId))clean.maintenanceCompletedDates[taskId]=todayMY();else if(!clean.completedTaskIds.includes(taskId))delete clean.maintenanceCompletedDates[taskId];}
    clean.taskSnapshot=clean.status==='completed'?structuredClone(tasks):undefined;clean.visitSnapshot=clean.status==='completed'?structuredClone(resolved):undefined;
    clean.updatedAt=new Date().toISOString();old.store.progressByVisit[id]=clean;if(clean.narwalModule!=='unknown'){old.store.settings.narwalModule=clean.narwalModule;}writeState(db,old.store,old.revision);
    if(clean.status==='completed'&&prev.status!=='completed')notify(db,'completed',id,'上门人员已完成任务并提交反馈，请检查记录。',`complete:${id}:${clean.updatedAt}`);
    if(clean.status==='deferred'&&prev.status!=='deferred')notify(db,'deferred',id,'上门任务已记录延期，请主人处理未完成事项。',`deferred:${id}:${clean.updatedAt}`);
    if(p.issues.length>prev.issues.length)notify(db,'issue',id,'上门人员记录了新的异常，请主人查看。',`issue:${id}:${clean.updatedAt}`);
    audit(db,user.username,'progress.update',id);reminderTick(db);emit();send(res,200,snapshot(user));return;
   }
   if(path==='/api/remote'&&method==='POST'){
    const body=await json(req),old=readState(db),v=old.store.visits.find(v=>v.visitId===body.visitId);ensure(v,'排班不存在',404);ensure(['narwal_local','narwal_mop','narwal_sweep','litter_empty'].includes(body.kind),'请求类型无效');
    const p=old.store.progressByVisit[v.visitId]||createEmptyProgress();
    if(body.action==='resolve'){
     owner();ensure(isText(body.note,2000)&&body.note.trim(),'请填写实际处理结果');
     p.remoteConfirmedIds=[...new Set([...p.remoteConfirmedIds,body.kind])];p.updatedAt=new Date().toISOString();old.store.progressByVisit[v.visitId]=p;writeState(db,old.store,old.revision);
     db.prepare('UPDATE notifications SET resolved_at=? WHERE dedupe=?').run(new Date().toISOString(),`remote:${v.visitId}:${body.kind}`);
     audit(db,user.username,'remote.confirm',`${v.visitId}:${body.kind}:${body.note}`);
    }else{
     if(body.kind!=='litter_empty')ensure(p.narwalFloorConfirmed,'请先确认实地检查地面安全，才能请求启动。',422);
     if(['narwal_local','narwal_sweep'].includes(body.kind))ensure(p.narwalModule==='sweep','请先实地确认安装了扫地模块。',422);
     if(body.kind==='narwal_mop')ensure(p.narwalModule==='mop','请先实地确认安装了拖地模块。',422);
     if(body.kind==='narwal_sweep')ensure(v.cleanMode==='B_WHOLE_SWEEP','本次并非B类，请先由主人核对调整流程。',422);
     if(['narwal_local','narwal_mop'].includes(body.kind))ensure(v.cleanMode==='A_LOCAL_MOP','本次并非A类，请先由主人核对调整流程。',422);
     if(body.kind==='narwal_mop')ensure(p.remoteConfirmedIds.includes('narwal_local'),'请先由主人确认局部扫地已完成归位，再请求拖地。',422);
     notify(db,body.kind,v.visitId,'上门人员请求主人远程配合，请打开本次任务核对设备状态。',`remote:${v.visitId}:${body.kind}`);audit(db,user.username,'remote.request',`${v.visitId}:${body.kind}`);
    }
    emit();send(res,200,snapshot(user));return;
   }
   if(path==='/api/issues/resolve'&&method==='POST'){
    owner();const body=await json(req),old=readState(db),p=old.store.progressByVisit[body.visitId],issue=p?.issues.find(i=>i.id===body.issueId);ensure(issue,'异常不存在',404);ensure(isText(body.resolution,2000)&&body.resolution.trim(),'请填写处理说明');issue.resolved=true;issue.resolution=body.resolution;p.updatedAt=new Date().toISOString();writeState(db,old.store,old.revision);audit(db,user.username,'issue.resolve',body.issueId);emit();send(res,200,snapshot(user));return;
   }
   if(path==='/api/notifications/read'&&method==='POST'){
    owner();const body=await json(req);ensure(Number.isInteger(body.id),'通知ID无效');const n=db.prepare('SELECT * FROM notifications WHERE id=?').get(body.id);ensure(n,'通知不存在',404);ensure(!n.kind.startsWith('narwal_')&&n.kind!=='litter_empty','远程请求请使用实际处理确认。');db.prepare('UPDATE notifications SET resolved_at=? WHERE id=?').run(new Date().toISOString(),body.id);emit();send(res,200,snapshot(user));return;
   }
   if(path==='/api/upload'&&method==='POST'){
    const isLibrary=url.searchParams.get('purpose')==='library';if(isLibrary)owner();
    const visitId=url.searchParams.get('visitId'),category=url.searchParams.get('category')==='water_before'?'water_before':'feedback';
    const old=readState(db);if(!isLibrary)ensure(old.store.visits.some(v=>v.visitId===visitId),'请指定有效上门场次');
    const data=await readBody(req,80*1024*1024);let ext,kind;
    if(data.subarray(0,3).equals(Buffer.from([255,216,255]))){ext='.jpg';kind='image';}
    else if(data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))){ext='.png';kind='image';}
    else if(data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP'){ext='.webp';kind='image';}
    else if(data.toString('ascii',4,8)==='ftyp'){ext='.mp4';kind='video';}
    else throw error('仅支持JPEG/PNG/WebP图片或MP4兼容视频。',415);
    ensure(category!=='water_before'||kind==='image','补水前记录需要照片');
    const id=randomUUID(),filename=id+ext,name=String(url.searchParams.get('name')||'上传素材').slice(0,200);writeFileSync(resolve(mediaDir,filename),data,{flag:'wx'});
    db.prepare('INSERT INTO uploads VALUES(?,?,?,?,?,?,?)').run(id,filename,name,kind,isLibrary?'library':category,isLibrary?null:visitId,user.username);
    if(isLibrary){const mediaId=url.searchParams.get('mediaId');ensure(mediaId&&/^[\w-]{1,100}$/.test(mediaId),'素材ID无效');old.store.media[mediaId]={id:mediaId,kind,title:name,sourceHint:'主人上传',status:'ready',url:`/api/media/${filename}`};writeState(db,old.store,old.revision);audit(db,user.username,'media.replace',mediaId);emit();send(res,200,snapshot(user));}
    else {audit(db,user.username,'attachment.upload',visitId);send(res,200,{attachment:{id,name,category,url:`/api/media/${filename}`,kind}});}return;
   }
   if(path==='/api/calendar.ics'&&method==='GET'){res.writeHead(200,{'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':'attachment; filename="care-reminders.ics"'});res.end(calendarICS(readState(db).store));return;}
   if(path==='/api/export'&&method==='GET'){owner();res.setHeader('Content-Disposition','attachment; filename="care-private-export.json"');send(res,200,readState(db));return;}
   if(path.startsWith('/api/media/')&&['GET','HEAD'].includes(method)){
    const name=decodeURIComponent(path.slice('/api/media/'.length));ensure(name===basename(name)&&/^[\w.-]+$/.test(name),'文件名无效',400);
    const file=resolve(mediaDir,name);ensure(file.startsWith(resolve(mediaDir)+(process.platform==='win32'?'\\':'/')),'invalid path');
    ensure(existsSync(file)&&statSync(file).isFile(),'素材暂未就绪',404);
    const size=statSync(file).size,mime=MIME[extname(file)]||'application/octet-stream';res.setHeader('Content-Type',mime);res.setHeader('Accept-Ranges','bytes');
    const range=req.headers.range;
    if(range){const m=/^bytes=(\d*)-(\d*)$/.exec(range);ensure(m&&(m[1]||m[2]),'无效Range',416);let start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2])),end=m[1]?(m[2]?Number(m[2]):size-1):size-1;end=Math.min(size-1,end);if(start>=size||start>end){res.setHeader('Content-Range',`bytes */${size}`);throw error('Range超出文件范围',416);}res.writeHead(206,{'Content-Length':end-start+1,'Content-Range':`bytes ${start}-${end}/${size}`});if(method==='HEAD')res.end();else createReadStream(file,{start,end}).pipe(res);}
    else{res.writeHead(200,{'Content-Length':size});if(method==='HEAD')res.end();else createReadStream(file).pipe(res);}return;
   }
   ensure(!path.startsWith('/api/'),'接口不存在',404);
   ensure(['GET','HEAD'].includes(method),'不支持此方法',405);
   const file=resolve(distDir,path==='/'?'index.html':'.'+path);ensure(file.startsWith(resolve(distDir)+ (process.platform==='win32'?'\\':'/')),'禁止访问',403);ensure(existsSync(file)&&statSync(file).isFile(),'页面不存在，请先npm run build。',404);
   res.writeHead(200,{'Content-Type':MIME[extname(file)]||'application/octet-stream'});if(method==='HEAD')res.end();else createReadStream(file).pipe(res);
  }catch(e){if(!res.headersSent)send(res,e.status||500,{error:e.status?e.message:'服务暂时不可用，请重试。'});else res.end();if(!e.status)console.error('request failed',e.message);}
 });
 let delivering=false;
 const tick=setInterval(async()=>{try{reminderTick(db);if(!delivering){delivering=true;await deliverOutbox(db);}}catch(e){console.error('reminder tick failed',e.message);}finally{delivering=false;}},60000);tick.unref();
 server.on('close',()=>{clearInterval(tick);for(const r of listeners)r.end();});
 return {server,db};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 if(process.env.NODE_ENV==='production'&&!process.env.PUBLIC_ORIGIN?.startsWith('https://'))throw new Error('Production requires HTTPS PUBLIC_ORIGIN');
 const {server}=createApp();const host=process.env.HOST||'127.0.0.1',port=Number(process.env.PORT||8787);server.listen(port,host,()=>console.log(`Cat Care server ready: http://${host}:${port} (Asia/Kuala_Lumpur)`));
}
