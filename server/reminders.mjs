import { todayMY, daysBetween, maintenanceFor, buildTasksForVisit, modeLabel } from '../src/domain.ts';
import { readState } from './db.mjs';
export function notify(db,kind,visitId,message,dedupe) {
  db.prepare('INSERT OR IGNORE INTO notifications(dedupe,kind,visit_id,message,created_at) VALUES(?,?,?,?,?)').run(dedupe,kind,visitId,message,new Date().toISOString());
}
export function reminderTick(db, now=new Date()) {
 const {store}=readState(db),today=todayMY(now),time=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kuala_Lumpur',hour:'2-digit',minute:'2-digit',hour12:false}).format(now);
 for(const v of store.visits) {
  const progress=store.progressByVisit[v.visitId];
  if(progress?.status==='completed')continue;
  const delta=daysBetween(today,v.date);
  if(delta===1)notify(db,'visit',v.visitId,`明天有上门安排，请查看最新清单。`,`tomorrow:${v.visitId}:${v.date}`);
  if(delta===0 && time>=store.settings.reminderTime){
   const flags=maintenanceFor(v,store),extras=buildTasksForVisit(v,store).filter(t=>t.badgeKind!=='routine').map(t=>t.title);
   notify(db,'today',v.visitId,`今天有上门安排。${modeLabel(v.cleanMode)}；${extras.join('；')}。${flags.missingFilterBaseline||flags.missingLitterBaseline?'维护基准待补充。':''}`,`today:${v.visitId}:${v.date}`);
  }
  if(delta<0)notify(db,'overdue',v.visitId,`${v.date} 的任务尚未确认完成，请处理延期或未完成项。`,`overdue:${v.visitId}:${v.date}`);
 }
 // Remove stale date reminders after changes, preserving the audit record.
 for(const n of db.prepare("SELECT * FROM notifications WHERE resolved_at IS NULL AND kind IN ('visit','today','overdue')").all()) {
  const v=store.visits.find(v=>v.visitId===n.visit_id);
  if(!v || store.progressByVisit[n.visit_id]?.status==='completed' || !n.dedupe.endsWith(v.date))db.prepare('UPDATE notifications SET resolved_at=? WHERE id=?').run(now.toISOString(),n.id);
 }
}
export async function deliverOutbox(db) {
 // Explicit opt-in only. Endpoint must be HTTPS; payload deliberately omits home data and dates.
 const endpoint=process.env.NOTIFICATION_WEBHOOK;
 if(!endpoint)return;
 if(!endpoint.startsWith('https://'))throw new Error('NOTIFICATION_WEBHOOK must use HTTPS');
 const list=db.prepare("SELECT * FROM notifications WHERE delivery IN ('in_app','retry') AND resolved_at IS NULL AND next_attempt<=? AND attempts<8 LIMIT 10").all(Date.now());
 for(const n of list){
  try{
   const r=await fetch(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'Content-Type':'application/json',...(process.env.WEBHOOK_TOKEN?{Authorization:`Bearer ${process.env.WEBHOOK_TOKEN}`}:{})},body:JSON.stringify({eventId:n.id,event:n.kind,title:'猫咪照护工作台有新消息',message:'请登录私人工作台查看详情。'})});
   if(!r.ok)throw new Error('delivery rejected');
   db.prepare("UPDATE notifications SET delivery='sent',attempts=attempts+1 WHERE id=?").run(n.id);
  }catch{db.prepare("UPDATE notifications SET delivery='retry',attempts=attempts+1,next_attempt=? WHERE id=?").run(Date.now()+Math.min(3600000,60000*2**n.attempts),n.id);}
 }
}
export function calendarICS(store) {
 const esc=s=>String(s).replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');
 const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//CatCare//Private Calendar//ZH','CALSCALE:GREGORIAN','METHOD:PUBLISH','X-WR-CALNAME:私人照护提醒','X-WR-TIMEZONE:Asia/Kuala_Lumpur','BEGIN:VTIMEZONE','TZID:Asia/Kuala_Lumpur','BEGIN:STANDARD','DTSTART:19700101T000000','TZOFFSETFROM:+0800','TZOFFSETTO:+0800','TZNAME:MYT','END:STANDARD','END:VTIMEZONE'];
 for(const v of store.visits){
  lines.push('BEGIN:VEVENT',`UID:${esc(v.visitId)}@cat-care.local`,`DTSTAMP:${new Date().toISOString().replace(/[-:]/g,'').split('.')[0]}Z`,`DTSTART;TZID=Asia/Kuala_Lumpur:${v.date.replace(/-/g,'')}T${store.settings.reminderTime.replace(':','')}00`,'DURATION:PT15M','SUMMARY:私人照护安排','DESCRIPTION:请登录私人工作台查看最新日期和任务。此时间为提醒时间，非约定上门时段。','CLASS:PRIVATE','BEGIN:VALARM','TRIGGER:-P1D','ACTION:DISPLAY','DESCRIPTION:明天有私人照护安排','END:VALARM','BEGIN:VALARM','TRIGGER:-PT2H','ACTION:DISPLAY','DESCRIPTION:私人照护提醒','END:VALARM','END:VEVENT');
 }
 lines.push('END:VCALENDAR');return lines.join('\r\n')+'\r\n';
}
