// Isolated browser acceptance server. Never writes to the real household database or media.
import { resolve } from 'node:path';
import { mkdirSync, cpSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { openDatabase, setUser } from '../server/db.mjs';
import { createApp } from '../server/app.mjs';
const root=resolve('_analysis/qa'),dbpath=resolve(root,'care.sqlite');
mkdirSync(root,{recursive:true});if(existsSync(dbpath)&&!process.argv.includes('--reuse'))throw new Error('QA data exists. Use a fresh QA directory or review before removing.');
cpSync(resolve('private-media'),resolve(root,'media'),{recursive:true});
const db=openDatabase(dbpath),password=randomBytes(22).toString('base64url');
setUser(db,'qa-owner','owner',password);setUser(db,'qa-sitter','sitter',password);writeFileSync(resolve(root,'access.json'),JSON.stringify({password}),{mode:0o600});
const {server}=createApp({db,mediaDir:resolve(root,'media')});server.listen(8790,'127.0.0.1',()=>console.log('Isolated QA ready at http://127.0.0.1:8790'));
