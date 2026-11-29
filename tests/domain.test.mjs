import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestSeed as createSeed } from './fixture.mjs';
import { createEmptyProgress, buildTasksForVisit, maintenanceFor, resolveVisit, gateError, sanitizeProgress, sortedVisits, todayMY, effectiveMode } from '../src/domain.ts';
import { calendarICS, reminderTick } from '../server/reminders.mjs';
import { openDatabase } from '../server/db.mjs';

test('confirmed 14 dates and Malaysia timezone, no invented baseline',()=>{
 const s=createSeed();assert.equal(s.visits.length,14);assert.equal(s.visits[0].date,'2036-12-03');assert.equal(s.visits.at(-1).date,'2037-01-18');
 assert.equal(todayMY(new Date('2036-12-02T16:01:00Z')),'2036-12-03');assert.equal(s.settings.lastFilterDate,'');assert.equal(maintenanceFor(s.visits[4],s).replaceFilter,false);
});
test('A and B follow latest workflows and actual-state recovery warning',()=>{
 const s=createSeed();const a=buildTasksForVisit(s.visits[0],s),b=buildTasksForVisit(s.visits[1],s);assert(a.some(t=>t.id==='task-narwal-j1'));assert(!a.some(t=>t.id==='task-narwal-b'));assert(b.some(t=>t.id==='task-narwal-b'));assert(effectiveMode(s,s.visits[1]).includes('尚未确认完成'));
 const p=createEmptyProgress(),v=resolveVisit(s.visits[0],s),t=a.find(t=>t.id==='task-narwal-j1');p.narwalFloorConfirmed=true;p.narwalModule='mop';assert(gateError(t,v,p));p.remoteConfirmedIds=['narwal_local'];assert.equal(gateError(t,v,p),null);
});
test('water every two visits; missed maintenance remains due until actual completion',()=>{
 const s=createSeed();assert(!maintenanceFor(s.visits[0],s).washFountain);assert(maintenanceFor(s.visits[1],s).washFountain);assert(!maintenanceFor(s.visits[2],s).washFountain);assert(maintenanceFor(s.visits[2],s,'2036-12-11').washFountain);
 s.progressByVisit['visit-2']={...createEmptyProgress(),status:'completed',completedTaskIds:['task-fountain-wash']};assert(!maintenanceFor(s.visits[2],s).washFountain);assert(maintenanceFor(s.visits[3],s).washFountain);
});
test('14-day maintenance based on actual dates and visit edits',()=>{
 const s=createSeed();s.settings.lastFilterDate='2036-11-30';s.settings.lastLitterDate='2036-11-30';assert(!maintenanceFor(s.visits[2],s).replaceFilter);assert(maintenanceFor(s.visits[3],s).replaceFilter);
 s.progressByVisit['visit-4']={...createEmptyProgress(),status:'completed',completedTaskIds:['task-filter','task-litter-replace']};assert(!maintenanceFor(s.visits[4],s).replaceFilter);assert(maintenanceFor(s.visits[7],s).replaceFilter);
 s.visits[7].date='2036-12-27';assert(!maintenanceFor(s.visits[7],s).replaceFilter);
});
test('double OK AND reset are required after any litter addition; revocation clears completion',()=>{
 const s=createSeed(),v=resolveVisit(s.visits[0],s),t=s.routineTasks.find(t=>t.id==='task-petkit-litter'),p=createEmptyProgress();p.litterRefilledThisVisit=true;
 assert(gateError(t,v,p));p.doubleOkConfirmed=true;assert(gateError(t,v,p));p.litterResetConfirmed=true;assert.equal(gateError(t,v,p),null);p.completedTaskIds=[t.id];p.doubleOkConfirmed=false;assert(!sanitizeProgress(p,v,s).completedTaskIds.includes(t.id));
});
test('door and floor revocation invalidate checked tasks',()=>{
 const s=createSeed(),v=s.visits[1],p=createEmptyProgress();p.doorLockConfirmed=true;p.narwalFloorConfirmed=true;p.narwalModule='sweep';p.completedTaskIds=['task-exit-safety','task-narwal-b'];assert.equal(sanitizeProgress(p,v,s).completedTaskIds.length,2);p.doorLockConfirmed=false;p.narwalFloorConfirmed=false;assert.equal(sanitizeProgress(p,v,s).completedTaskIds.length,0);
});
test('check visits keep safety, do not consume regular water count',()=>{
 const s=createSeed();s.visits.push({...s.visits[0],visitId:'check',date:'2036-12-02',kind:'check'});s.visits=sortedVisits(s.visits);const check=s.visits[0];assert.equal(check.visitNumber,0);assert.equal(s.visits[1].visitNumber,1);assert(buildTasksForVisit(check,s).some(t=>t.id==='task-exit-safety'));assert(!buildTasksForVisit(check,s).some(t=>t.id==='task-narwal-j1'));
});
test('per-visit tasks and overrides do not spread to other dates',()=>{
 const s=createSeed();s.customTasks=[{...s.routineTasks[0],id:'custom-one',safetyGate:undefined,visitId:'visit-1'}];s.visits[0].taskOverrides={'task-entry':{summary:'单次说明'}};assert(buildTasksForVisit(s.visits[0],s).some(t=>t.id==='custom-one'));assert(!buildTasksForVisit(s.visits[1],s).some(t=>t.id==='custom-one'));assert.equal(buildTasksForVisit(s.visits[0],s).find(t=>t.id==='task-entry').summary,'单次说明');
});
test('ICS has Malaysian timezone, generic privacy-safe titles and alarms',()=>{
 const text=calendarICS(createSeed());assert(text.includes('TZID:Asia/Kuala_Lumpur'));assert.equal(text.match(/BEGIN:VEVENT/g).length,14);assert.equal(text.match(/BEGIN:VALARM/g).length,28);assert(!text.includes('长期无人'));assert(!text.includes('门口'));assert(text.includes('20361203T090000'));
});
test('reminders are durable, deduplicated and generated at Malaysian date/time',()=>{
 const db=openDatabase(':memory:',createSeed);reminderTick(db,new Date('2036-12-02T01:00:00Z'));reminderTick(db,new Date('2036-12-02T01:00:00Z'));assert.equal(db.prepare("SELECT count(*) n FROM notifications WHERE kind='visit'").get().n,1);reminderTick(db,new Date('2036-12-03T01:00:00Z'));assert.equal(db.prepare("SELECT count(*) n FROM notifications WHERE kind='today'").get().n,1);reminderTick(db,new Date('2036-12-04T01:00:00Z'));assert.equal(db.prepare("SELECT count(*) n FROM notifications WHERE kind='overdue'").get().n,1);db.close();
});

test('maintenance already performed counts even if other visit tasks are deferred',()=>{
 const s=createSeed();s.progressByVisit['visit-2']={...createEmptyProgress(),status:'deferred',completedTaskIds:['task-fountain-wash'],maintenanceCompletedDates:{'task-fountain-wash':'2036-12-07'}};
 assert(!maintenanceFor(s.visits[2],s).washFountain);assert(maintenanceFor(s.visits[3],s).washFountain);
});

test('future maintenance is forecast every cycle, while missed past work carries forward',()=>{
 const s=createSeed();s.settings.lastFilterDate='2036-11-30';s.settings.lastLitterDate='2036-11-30';
 assert(maintenanceFor(s.visits[3],s,'2036-11-29').replaceFilter);
 assert(!maintenanceFor(s.visits[4],s,'2036-11-29').replaceFilter);
 assert(maintenanceFor(s.visits[7],s,'2036-11-29').replaceFilter);
 assert(maintenanceFor(s.visits[4],s,'2036-12-16').replaceFilter);
});

test('completed visits retain a task snapshot when routine instructions change',()=>{
 const s=createSeed(),v=s.visits[0],original=buildTasksForVisit(v,s);s.progressByVisit[v.visitId]={...createEmptyProgress(),status:'completed',taskSnapshot:structuredClone(original)};
 s.routineTasks[0].summary='New instruction applies to future work';assert.equal(buildTasksForVisit(v,s)[0].summary,original[0].summary);
});
