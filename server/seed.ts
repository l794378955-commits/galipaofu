import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { PortalStoreState } from '../src/types/care.ts';
import { createTemplate } from './template.ts';
export function createSeed():PortalStoreState {
 const file=process.env.SEED_FILE || resolve(process.env.DATA_DIR || 'private-data','household-seed.json');
 return existsSync(file)?JSON.parse(readFileSync(file,'utf8')):createTemplate();
}
