import { openDatabase, setUser, audit, DB_PATH } from './db.mjs';
import { randomBytes } from 'node:crypto';
import { writeFileSync, existsSync } from 'node:fs';
const [command,...args]=process.argv.slice(2),db=openDatabase();
if(command==='bootstrap'){
 const output=args[0];if(!output)throw new Error('请提供本地凭据文件路径');
 if(existsSync(output))throw new Error('凭据文件已存在，不会覆盖。请使用新的文件路径。');
 if(db.prepare('SELECT COUNT(*) AS n FROM users').get().n)throw new Error('账号已存在，不会覆盖。使用set-user明确重置。');
 const owner=randomBytes(21).toString('base64url'),sitter=randomBytes(21).toString('base64url');
 db.exec('BEGIN IMMEDIATE');
 try{
 setUser(db,'owner','owner',owner);setUser(db,'sitter','sitter',sitter);
 writeFileSync(output,`私人照护工作台 · 仅保存在本机，请勿上传Git或转发整份文件\n预览：http://127.0.0.1:8787/\n主人账号：owner\n主人密码：${owner}\n照护员账号：sitter\n照护员密码：${sitter}\n\n主人密码仅供主人使用；只将照护员账号交给上门人员。\n运行 node server/manage.mjs set-user <账号> <owner或sitter> <新密码> 可重置（会撤销该账号所有会话）。\n正式部署前请重新生成账号密码，并配置HTTPS。\n`,{flag:'wx',mode:0o600});
 audit(db,'system','bootstrap');db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e;}
 console.log('账号已创建；凭据已写入指定本机文件（未打印密码）。');
}else if(command==='set-user'){
 let password=args[2];if(!password){let data='';for await(const c of process.stdin)data+=c;password=data.trim();}
 setUser(db,args[0],args[1],password);audit(db,'system','user.reset',args[0]);console.log('账号已创建/重置，会话已撤销。');
}else if(command==='disable-user'){
 db.prepare('UPDATE users SET active=0 WHERE username=?').run(args[0]);db.prepare('DELETE FROM sessions WHERE username=?').run(args[0]);audit(db,'system','user.disable',args[0]);console.log('账号已停用。');
}else if(command==='backup'){
 const {backup}=await import('node:sqlite');await backup(db,args[0]);console.log('SQLite在线备份已完成。');
}else{console.log('Commands: bootstrap <private-access-file>; set-user <username> <owner|sitter> [password via stdin]; disable-user <username>; backup <absolute-path>');console.log('Database:',DB_PATH);}
db.close();
