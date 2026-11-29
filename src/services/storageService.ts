import type { PortalStoreState, SessionUser, Notification } from '../types/care';
export { createEmptyProgress } from '../domain';
export interface Snapshot { store:PortalStoreState; revision:number; user:SessionUser; notifications:Notification[]; capabilities:{storage:string;sync:string;push:string}; }
let csrf = '';
export async function session() {
  const r=await fetch('/api/session',{credentials:'same-origin'});
  if(!r.ok) return null;
  const d=await r.json();csrf=d.csrf;return d.user as SessionUser;
}
export async function api<T = Snapshot>(path:string, method='GET', body?:unknown):Promise<T> {
 const r=await fetch(path,{method,credentials:'same-origin',headers:{...(body!==undefined?{'Content-Type':'application/json'}:{}),...(method!=='GET'?{'X-CSRF-Token':csrf}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
 const data=await r.json();if(!r.ok) throw new Error(data.error || '请求失败，请重试');return data;
}
export async function uploadFile(file:File, params:Record<string,string>) {
 const r=await fetch('/api/upload?'+new URLSearchParams({...params,name:file.name}),{method:'POST',credentials:'same-origin',headers:{'X-CSRF-Token':csrf,'Content-Type':file.type||'application/octet-stream'},body:file});
 const d=await r.json();if(!r.ok)throw new Error(d.error||'上传失败');return d;
}
