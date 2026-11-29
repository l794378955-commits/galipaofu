import type { CareTask, PortalStoreState, VisitProgress, VisitScheduleItem } from './types/care.ts';

export const TIMEZONE = 'Asia/Kuala_Lumpur';
export const modeLabel = (mode: string) => mode === 'A_LOCAL_MOP' ? 'A类：局部扫地 → 全屋拖地' : 'B类：换回扫地 → 全屋扫地';
export const todayMY = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
export const weekdayMY = (date: string) => new Intl.DateTimeFormat('zh-CN', { timeZone: TIMEZONE, weekday: 'short' }).format(new Date(date + 'T12:00:00+08:00'));
export const daysBetween = (a: string, b: string) => Math.floor((Date.parse(b + 'T00:00:00+08:00') - Date.parse(a + 'T00:00:00+08:00')) / 86400000);
export function createEmptyProgress(): VisitProgress {
  return { completedTaskIds: [], litterRefilledThisVisit: false, doubleOkConfirmed: false, litterResetConfirmed: false, narwalModule: 'unknown', doorLockConfirmed: false, narwalFloorConfirmed: false, remoteConfirmedIds: [], issues: [], updatedAt: new Date().toISOString(), status: 'in_progress', waterBefore: '', grooming: { curry: '', puff: '' }, groomingReason: '', notes: '', attachments: [], completedAt: null };
}
export function sortedVisits(visits: VisitScheduleItem[]) {
  let number = 0;
  return [...visits].sort((a,b) => a.date.localeCompare(b.date) || a.visitId.localeCompare(b.visitId)).map(v => ({...v, visitNumber: v.kind === 'check' ? 0 : ++number, weekday: weekdayMY(v.date)}));
}
// Periods follow actual confirmed completions, never a guessed departure service date.
export function maintenanceFor(visit: VisitScheduleItem, store: PortalStoreState, asOf = todayMY()) {
  const prior = sortedVisits(store.visits).filter(v => v.visitId !== visit.visitId && v.date <= visit.date && v.kind !== 'check');
  const lastDone = (task: string, initial: string) => {
    const actual = Object.entries(store.progressByVisit).filter(([id,p])=>id!==visit.visitId && p.completedTaskIds.includes(task)).map(([id,p])=>p.maintenanceCompletedDates?.[task] || prior.find(v=>v.visitId===id)?.date || '').filter(d=>d && d<=visit.date).sort();
    return actual.at(-1) || initial;
  };
  const filterDate = lastDone('task-filter', store.settings.lastFilterDate);
  const litterDate = lastDone('task-litter-replace', store.settings.lastLitterDate);
  const lastWash = lastDone('task-fountain-wash', store.settings.lastWaterDate);
  const timeline = sortedVisits(store.visits).filter(v=>v.date<=visit.date);
  const projectedPeriodic = (flag:'replaceFilter'|'refillLitterPlanned', baseline:string, interval:number) => {
    if(!baseline) return visit.maintenanceFlags[flag];
    let projectedBase=baseline;
    for(const v of timeline){
      if(v.date<projectedBase)continue;
      const due=v.maintenanceFlags[flag] || daysBetween(projectedBase,v.date)>=interval;
      if(v.visitId===visit.visitId)return due;
      // Future scheduled maintenance is a forecast; past unconfirmed work stays overdue.
      if(due && v.date>=asOf)projectedBase=v.date;
    }
    return visit.maintenanceFlags[flag];
  };
  let count=0, washFountain=visit.maintenanceFlags.washFountain;
  for(const v of timeline){
    if(lastWash && v.date<=lastWash)continue;
    if(v.kind!=='check')count++;
    const due=v.maintenanceFlags.washFountain || (v.kind!=='check' && count>=store.settings.waterEveryVisits);
    if(v.visitId===visit.visitId){washFountain=due;break;}
    if(due && v.date>=asOf)count=0;
  }
  return {
    washFountain,
    replaceFilter: projectedPeriodic('replaceFilter',filterDate,store.settings.filterDays),
    refillLitterPlanned: projectedPeriodic('refillLitterPlanned',litterDate,store.settings.litterDays),
    missingFilterBaseline: !filterDate, missingLitterBaseline: !litterDate
  };
}
export function resolveVisit(visit: VisitScheduleItem, store: PortalStoreState): VisitScheduleItem {
  const p=store.progressByVisit[visit.visitId];
  if(p?.status==='completed' && p.visitSnapshot)return p.visitSnapshot;
  return { ...visit, maintenanceFlags: maintenanceFor(visit, store) };
}
export function buildTasksForVisit(visit: VisitScheduleItem, store: PortalStoreState): CareTask[] {
  const completed=store.progressByVisit[visit.visitId];
  if(completed?.status==='completed' && completed.taskSnapshot)return completed.taskSnapshot;
  const flags = maintenanceFor(visit, store);
  let tasks = store.routineTasks.filter(t => !t.appliesToMode || t.appliesToMode.includes(visit.cleanMode));
  if (visit.kind === 'check') tasks = tasks.filter(t => ['task-entry', 'task-cats', 'task-exit-safety'].includes(t.id));
  const task = (id: string, title: string, summary: string, phase: CareTask['phase'], extra: Partial<CareTask> = {}): CareTask => ({ id, title, summary, phase, badgeText: '本次维护', badgeKind: 'maintenance', steps: [{ id: 's1', text: summary }], mediaIds: [], ...extra });
  if (flags.washFountain) tasks.push(task('task-fountain-wash','彻底清洗饮水机并更换纯净水','拆卸清洗按实拍视频；底部擦干后装回，确认正常出水。','devices',{mediaIds:['vid_fountain_wash']}));
  if (flags.replaceFilter) tasks.push(task('task-filter','更换饮水机滤芯','更换滤芯并检查安装与正常出水；完成日期作为下次维护基准。','devices',{mediaIds:['img_fountain']}));
  if (flags.refillLitterPlanned) tasks.push(task('task-litter-replace','彻底更换猫砂（先联系主人）','必须先请求主人远程清空。确认主人已清空后换砂，不超过MAX；双击OK并确认正常复位。','devices',{safetyGate:'litter_double_ok',requiresOwnerRemote:true,mediaIds:['vid_litter_double_ok']}));
  const extras = store.customTasks.filter(t => (!t.visitId || t.visitId === visit.visitId) && (!t.appliesToMode || t.appliesToMode.includes(visit.cleanMode)));
  tasks = [...tasks, ...extras].filter(t => !visit.disabledTaskIds?.includes(t.id) || !!t.safetyGate || ['task-entry','task-cats','task-water'].includes(t.id));
  return tasks.map(t => ({...t, ...(visit.taskOverrides?.[t.id] || {}), safetyGate:t.safetyGate}));
}
export function gateError(task: CareTask, visit: VisitScheduleItem, p: VisitProgress): string | null {
  if (task.safetyGate === 'litter_double_ok' && (p.litterRefilledThisVisit || visit.maintenanceFlags.refillLitterPlanned) && (!p.doubleOkConfirmed || !p.litterResetConfirmed)) return '补充猫砂后必须双击OK按键，并确认设备正常复位。';
  if (task.id === 'task-litter-replace' && !p.remoteConfirmedIds.includes('litter_empty')) return '请等待主人远程清空，并由主人确认已处理。';
  if (task.safetyGate === 'door_lock_check' && !p.doorLockConfirmed) return '请关紧大门，反复推拉确认完全锁好。';
  if (task.safetyGate === 'narwal_floor_safe' && !p.narwalFloorConfirmed) return '请实地检查死角、排泄物、呕吐物、电线和杂物，再确认地面安全。';
  if (task.id === 'task-narwal-j1' && (!p.remoteConfirmedIds.includes('narwal_local') || p.narwalModule !== 'mop')) return 'A类需主人确认局部扫地已完成归位，再确认已换好拖地模块。';
  if (task.id === 'task-narwal-b' && p.narwalModule !== 'sweep') return 'B类需确认已换回扫地模块。';
  if (task.id === 'task-cats' && (!p.grooming.curry || !p.grooming.puff || ((p.grooming.curry === 'skipped' || p.grooming.puff === 'skipped') && !p.groomingReason.trim()))) return '请记录两只猫的梳毛情况；不配合时填写原因。';
  if (task.id === 'task-water' && visit.visitNumber === 1 && (!p.waterBefore.trim() || !p.attachments.some(a=>a.category === 'water_before'))) return '首次上门请记录补水前水量，并上传补水前照片。';
  return null;
}
export function sanitizeProgress(p: VisitProgress, visit: VisitScheduleItem, store: PortalStoreState): VisitProgress {
  const resolved = resolveVisit(visit, store), tasks = buildTasksForVisit(visit, store);
  const valid = p.completedTaskIds.filter(id => tasks.some(t => t.id === id && !gateError(t,resolved,p)));
  const complete = tasks.length > 0 && tasks.every(t => valid.includes(t.id));
  return {...p, completedTaskIds:valid, status:p.status === 'completed' && !complete ? 'in_progress' : p.status, completedAt:p.status === 'completed' && complete ? p.completedAt : null};
}
export function effectiveMode(store: PortalStoreState, visit: VisitScheduleItem) {
  const prev=sortedVisits(store.visits).filter(v=>v.date<visit.date && v.kind!=='check').at(-1);
  const notes:string[]=[];
  if(prev && store.progressByVisit[prev.visitId]?.status!=='completed')notes.push(`上次 ${prev.date} 尚未确认完成，请核对实际模块和未完成事项，由主人调整本次流程。`);
  if(['running','pending'].includes(store.settings.narwalState))notes.push('设备记录为运行中或待处理。先确认实际已归位；未归位不能强行拆换模块。');
  if(visit.cleanMode==='A_LOCAL_MOP' && store.settings.narwalModule==='mop')notes.push('当前记录为拖地模块：局部扫地前先核对上次拖地状态，并换回扫地模块；局部完成归位后再换拖地。');
  if(visit.cleanMode==='B_WHOLE_SWEEP' && store.settings.narwalModule==='sweep')notes.push('当前已记录扫地模块：现场核对一致时无需重复拆换，仍需检查基站、水箱和地面安全。');
  if(store.settings.narwalModule==='unknown')notes.push('模块待实地确认，不凭日历或摄像头判断设备已就绪。');
  return notes.join(' ');
}
