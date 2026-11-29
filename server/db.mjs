import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { createSeed } from './seed.ts';
export const DB_PATH = resolve(process.env.DATA_DIR || 'private-data', 'care.sqlite');
export function openDatabase(path = DB_PATH, seedFactory = createSeed) {
  mkdirSync(dirname(path), {recursive:true});
  const db=new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS portal (id INTEGER PRIMARY KEY CHECK(id=1), revision INTEGER NOT NULL, document TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users (username TEXT PRIMARY KEY, role TEXT CHECK(role IN ('owner','sitter')) NOT NULL, salt TEXT NOT NULL, password_hash TEXT NOT NULL, active INTEGER DEFAULT 1);
    CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, username TEXT REFERENCES users(username), csrf TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS notifications (id INTEGER PRIMARY KEY, dedupe TEXT UNIQUE, kind TEXT NOT NULL, visit_id TEXT, message TEXT NOT NULL, created_at TEXT NOT NULL, resolved_at TEXT, delivery TEXT DEFAULT 'in_app', attempts INTEGER DEFAULT 0, next_attempt INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS uploads (id TEXT PRIMARY KEY, filename TEXT UNIQUE NOT NULL, original_name TEXT NOT NULL, kind TEXT NOT NULL, category TEXT NOT NULL, visit_id TEXT, username TEXT NOT NULL REFERENCES users(username));
    CREATE TABLE IF NOT EXISTS audit (id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, username TEXT NOT NULL, action TEXT NOT NULL, target TEXT NOT NULL);
  `);
  if(!db.prepare('SELECT id FROM portal WHERE id=1').get()) db.prepare('INSERT INTO portal VALUES(1,1,?)').run(JSON.stringify(seedFactory()));
  return db;
}
export function readState(db) { const row=db.prepare('SELECT * FROM portal WHERE id=1').get(); return {revision:row.revision,store:JSON.parse(row.document)}; }
export function writeState(db, store, expectedRevision) {
  const r=db.prepare('UPDATE portal SET document=?, revision=revision+1 WHERE id=1 AND revision=?').run(JSON.stringify(store),expectedRevision);
  if(!r.changes) { const e=new Error('数据已由其他设备更新，请刷新后重试。');e.status=409;throw e; }
}
export function audit(db,user,action,target='') {db.prepare('INSERT INTO audit(created_at,username,action,target) VALUES(?,?,?,?)').run(new Date().toISOString(),user,action,target);}
export function setUser(db,username,role,password) {
  if(!/^[a-zA-Z0-9_-]{3,40}$/.test(username)||!['owner','sitter'].includes(role)||password.length<14) throw new Error('用户名3–40位字母数字；角色owner/sitter；密码至少14位。');
  const salt=randomBytes(24).toString('hex'), hash=scryptSync(password,salt,64).toString('hex');
  db.prepare('INSERT INTO users(username,role,salt,password_hash) VALUES(?,?,?,?) ON CONFLICT(username) DO UPDATE SET role=excluded.role,salt=excluded.salt,password_hash=excluded.password_hash,active=1').run(username,role,salt,hash);
  db.prepare('DELETE FROM sessions WHERE username=?').run(username);
}
export function verifyUser(db,username,password) {
  const u=db.prepare('SELECT * FROM users WHERE username=? AND active=1').get(username);
  const candidate=scryptSync(password,u?.salt || 'invalid-user-timing-salt',64);
  return u && timingSafeEqual(candidate,Buffer.from(u.password_hash,'hex')) ? {username:u.username,role:u.role}:null;
}
