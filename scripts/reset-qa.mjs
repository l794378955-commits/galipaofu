import { resolve } from 'node:path';
import { openDatabase, readState, writeState } from '../server/db.mjs';
import { createSeed } from '../server/seed.ts';
const db=openDatabase(resolve('_analysis/qa/care.sqlite'));
if(!db.prepare("SELECT username FROM users WHERE username='qa-owner'").get())throw new Error('Not the isolated QA database');
writeState(db,createSeed(),readState(db).revision);db.exec('DELETE FROM notifications');db.close();
