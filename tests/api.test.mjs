import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.mjs';
import { openDatabase, setUser, readState } from '../server/db.mjs';
import { createTestSeed } from './fixture.mjs';
import { weekdayMY } from '../src/domain.ts';
import { createEmptyProgress } from '../src/domain.ts';
let app,db,dir,base,owner,sitter;
async function login(username){const r=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password:'Test-password-very-long-123'})});assert.equal(r.status,200);const cookie=r.headers.get('set-cookie').split(';')[0],res=await fetch(base+'/api/session',{headers:{Cookie:cookie}}),data=await res.json();return {cookie,csrf:data.csrf};}
async function request(path,{user=owner,method='GET',body,headers={},raw}={}){
 const r=await fetch(base+path,{method,headers:{...(user?{Cookie:user.cookie,'X-CSRF-Token':user.csrf}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},body:raw|| (body!==undefined?JSON.stringify(body):undefined)});
 const data=r.headers.get('content-type')?.includes('application/json')?await r.json():await r.text();return {status:r.status,data,headers:r.headers};
}
before(async()=>{dir=mkdtempSync(join(tmpdir(),'cat-care-tests-'));db=openDatabase(join(dir,'test.sqlite'),createTestSeed);setUser(db,'owner','owner','Test-password-very-long-123');setUser(db,'sitter','sitter','Test-password-very-long-123');writeFileSync(join(dir,'sample.mp4'),Buffer.from('0000ftyp0000000000000000000000000000'));app=createApp({db,mediaDir:dir,distDir:dir});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+app.server.address().port;owner=await login('owner');sitter=await login('sitter');});
after(async()=>{app.server.closeAllConnections();await new Promise(r=>app.server.close(r));db.close();rmSync(dir,{recursive:true,force:true});});

test('unauthenticated state, media and export are denied',async()=>{for(const path of ['/api/state','/api/media/sample.mp4','/api/export'])assert.equal((await request(path,{user:null})).status,401);});
test('login cookies are HttpOnly, SameSite Strict; invalid credentials rejected',async()=>{const r=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'owner',password:'invalid'})});assert.equal(r.status,401);const ok=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'owner',password:'Test-password-very-long-123'})});assert.match(ok.headers.get('set-cookie'),/HttpOnly; SameSite=Strict/);});
test('sitter cannot edit config, media library, owner issue resolution or export',async()=>{
 const s=readState(db);assert.equal((await request('/api/config',{user:sitter,method:'PUT',body:s})).status,403);assert.equal((await request('/api/upload?purpose=library&mediaId=x',{user:sitter,method:'POST',raw:Buffer.from('test')})).status,403);assert.equal((await request('/api/export',{user:sitter})).status,403);assert.equal((await request('/api/issues/resolve',{user:sitter,method:'POST',body:{}})).status,403);
});
test('CSRF and hostile origins are rejected',async()=>{
 assert.equal((await request('/api/config',{method:'PUT',body:readState(db),headers:{'X-CSRF-Token':'bad'}})).status,403);
 assert.equal((await request('/api/config',{method:'PUT',body:readState(db),headers:{Origin:'https://evil.example'}})).status,403);
});
test('owner can change dates, add and delete visits; stale versions cannot overwrite',async()=>{
 const s=readState(db),changed=structuredClone(s.store);changed.visits[0].date='2036-12-04';changed.visits.push({...changed.visits[0],visitId:'temporary-check',kind:'check',date:'2036-12-02'});
 assert.equal((await request('/api/config',{method:'PUT',body:{revision:s.revision,store:changed}})).status,200);
 const result=readState(db);assert.equal(result.store.visits[0].visitNumber,0);assert.equal(result.store.visits[1].weekday,weekdayMY('2036-12-04'));assert.equal((await request('/api/config',{method:'PUT',body:s})).status,409);
 result.store.visits=result.store.visits.filter(v=>v.visitId!=='temporary-check');result.store.visits.find(v=>v.visitId==='visit-1').date='2036-12-03';assert.equal((await request('/api/config',{method:'PUT',body:result})).status,200);
});
test('invalid periods, dates and removal of safety gates fail server validation',async()=>{
 for(const mutate of [s=>{s.settings.filterDays=0;},s=>{s.visits[0].date='2036-02-30';},s=>{s.routineTasks=s.routineTasks.filter(t=>t.id!=='task-exit-safety');},s=>{s.routineTasks.find(t=>t.id==='task-petkit-litter').safetyGate=undefined;}]){const current=readState(db);mutate(current.store);assert.equal((await request('/api/config',{method:'PUT',body:current})).status,400);}
});
test('sitter can record progress; double OK and reset enforced on crafted requests',async()=>{
 let p=createEmptyProgress();p.litterRefilledThisVisit=true;p.completedTaskIds=['task-petkit-litter'];
 assert.equal((await request('/api/visits/visit-1/progress',{user:sitter,method:'PATCH',body:{progress:p,expectedUpdatedAt:null}})).status,422);
 p.doubleOkConfirmed=true;assert.equal((await request('/api/visits/visit-1/progress',{user:sitter,method:'PATCH',body:{progress:p,expectedUpdatedAt:null}})).status,422);
 p.litterResetConfirmed=true;let r=await request('/api/visits/visit-1/progress',{user:sitter,method:'PATCH',body:{progress:p,expectedUpdatedAt:null}});assert.equal(r.status,200);p=r.data.store.progressByVisit['visit-1'];assert(p.completedTaskIds.includes('task-petkit-litter'));
 const stamp=p.updatedAt;p.doubleOkConfirmed=false;r=await request('/api/visits/visit-1/progress',{user:sitter,method:'PATCH',body:{progress:p,expectedUpdatedAt:stamp}});assert.equal(r.status,200);assert(!r.data.store.progressByVisit['visit-1'].completedTaskIds.includes('task-petkit-litter'));
 assert.equal((await request('/api/visits/visit-1/progress',{user:sitter,method:'PATCH',body:{progress:p,expectedUpdatedAt:stamp}})).status,409);
});
test('door lock and initial water evidence cannot be bypassed',async()=>{
 for(const id of ['task-exit-safety','task-water']){const s=readState(db),p=structuredClone(s.store.progressByVisit['visit-1']);p.completedTaskIds=[id];assert.equal((await request('/api/visits/visit-1/progress',{user:sitter,method:'PATCH',body:{progress:p,expectedUpdatedAt:p.updatedAt}})).status,422);}
});
test('cannot claim completed with pending tasks; deferred requires a reason',async()=>{
 let p=structuredClone(readState(db).store.progressByVisit['visit-1']);p.status='completed';assert.equal((await request('/api/visits/visit-1/progress',{method:'PATCH',body:{progress:p,expectedUpdatedAt:p.updatedAt}})).status,422);
 p.status='deferred';assert.equal((await request('/api/visits/visit-1/progress',{method:'PATCH',body:{progress:p,expectedUpdatedAt:p.updatedAt}})).status,422);
 p.notes='机器人尚未归位，待主人协调';const r=await request('/api/visits/visit-1/progress',{user:sitter,method:'PATCH',body:{progress:p,expectedUpdatedAt:p.updatedAt}});assert.equal(r.status,200);assert.equal(r.data.store.progressByVisit['visit-1'].status,'deferred');assert(r.data.notifications.some(n=>n.kind==='deferred'));
});
test('unsafe robot remote requests blocked; sitter cannot forge owner confirmation',async()=>{
 assert.equal((await request('/api/remote',{user:sitter,method:'POST',body:{visitId:'visit-1',kind:'narwal_local'}})).status,422);
 assert.equal((await request('/api/remote',{user:sitter,method:'POST',body:{visitId:'visit-1',kind:'litter_empty',action:'resolve',note:'forged'}})).status,403);
 const p=structuredClone(readState(db).store.progressByVisit['visit-1']);p.remoteConfirmedIds=['litter_empty'];assert.equal((await request('/api/visits/visit-1/progress',{user:sitter,method:'PATCH',body:{progress:p,expectedUpdatedAt:p.updatedAt}})).status,403);
 const r=await request('/api/remote',{user:sitter,method:'POST',body:{visitId:'visit-1',kind:'litter_empty'}});assert.equal(r.status,200);assert(r.data.notifications.some(n=>n.kind==='litter_empty'&&!n.resolvedAt));
 assert.equal((await request('/api/remote',{method:'POST',body:{visitId:'visit-1',kind:'litter_empty',action:'resolve',note:'已实际远程清空猫砂'}})).status,200);
});
test('private video supports byte ranges; invalid ranges fail',async()=>{
 const r=await request('/api/media/sample.mp4',{user:sitter,headers:{Range:'bytes=0-7'}});assert.equal(r.status,206);assert.equal(r.headers.get('content-range'),'bytes 0-7/36');assert.equal(r.headers.get('cache-control'),'no-store, private');assert.equal((await request('/api/media/sample.mp4',{headers:{Range:'bytes=999-'}})).status,416);
});
test('file magic rejects HTML; library registration owner only; feedback upload private',async()=>{
 assert.equal((await request('/api/upload?visitId=visit-1',{user:sitter,method:'POST',raw:Buffer.from('<script>evil</script>'),headers:{'Content-Type':'image/jpeg'}})).status,415);
 const jpeg=Buffer.from([255,216,255,224,0,0,0,0]);const r=await request('/api/upload?visitId=visit-1&category=water_before&name=before.jpg',{user:sitter,method:'POST',raw:jpeg});assert.equal(r.status,200);assert.equal((await request(r.data.attachment.url,{user:null})).status,401);
 const p=structuredClone(readState(db).store.progressByVisit['visit-1']);p.attachments=[r.data.attachment];p.waterBefore='约半槽';p.status='in_progress';p.completedTaskIds=['task-water'];assert.equal((await request('/api/visits/visit-1/progress',{user:sitter,method:'PATCH',body:{progress:p,expectedUpdatedAt:p.updatedAt}})).status,200);
});
test('server data persists after SQLite close/reopen; passwords are not plaintext',()=>{
 const data=readState(db);assert(data.store.progressByVisit['visit-1']);const user=db.prepare('SELECT * FROM users WHERE username=?').get('owner');assert(!JSON.stringify(user).includes('Test-password'));const reopened=openDatabase(join(dir,'test.sqlite'),createTestSeed);assert.deepEqual(readState(reopened),data);reopened.close();
});
test('logout revokes the server session',async()=>{const other=await login('sitter');assert.equal((await request('/api/logout',{user:other,method:'POST',body:{}})).status,200);assert.equal((await request('/api/state',{user:other})).status,401);});
