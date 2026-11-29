import { execFileSync } from 'node:child_process';
import { existsSync,readFileSync } from 'node:fs';
const names=execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0').filter(Boolean);
const failures=[];
for(const path of names){
 if(/^(private-data|private-media|_analysis|prototype|docs\/legacy|outputs|work)\//.test(path)||/(^|\/)(\.env(?!\.example$)|care\.sqlite|HANDOFF\.md)|\.(mp4|mov|jpg|png|wav|pdf|zip)$/i.test(path))failures.push(path+': private/runtime file tracked');
 if(existsSync(path)){
  const s=readFileSync(path,'utf8');
  if(/(?:ghp_|github_pat_|sb_secret_)[a-zA-Z0-9_]{20,}/.test(s))failures.push(path+': possible credential');
 }
}
const file='private-data/household-seed.json';
if(existsSync(file)){
 const seed=JSON.parse(readFileSync(file,'utf8'));
 for(const path of names){if(!existsSync(path))continue;const s=readFileSync(path,'utf8');const matches=seed.visits.filter(v=>s.includes(v.date));if(matches.length>=1)failures.push(path+': contains a real visit date');}
}
if(failures.length){console.error(failures.join('\n'));process.exit(1);}
console.log(`Privacy check passed: ${names.length} tracked files; no private data/media/runtime directories or obvious tokens tracked. Manual review is still required before publication.`);
