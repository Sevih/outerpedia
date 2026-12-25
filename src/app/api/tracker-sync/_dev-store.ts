import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Remplace la table en dev, sans base : `.dev/tracker-sync.json` (gitignoré). */
const DIR = path.join(process.cwd(), '.dev');
const FILE = path.join(DIR, 'tracker-sync.json');

export const readRaw = (): Promise<string> => readFile(FILE, 'utf8').catch(() => '{}');

export async function writeRaw(raw: string): Promise<void> {
  await mkdir(DIR, { recursive: true });
  await writeFile(FILE, raw, 'utf8');
}
