import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

/** Remplace la table en dev, sans base : `.dev/tracker-sync.json` (gitignoré). */
const DIR = path.join(process.cwd(), '.dev');
const FILE = path.join(DIR, 'tracker-sync.json');

/** Un accès à la fois, comme le verrou de la table : un envoi et un dépôt se croisent. */
let queue: Promise<unknown> = Promise.resolve();
function locked<T>(run: () => Promise<T>): Promise<T> {
  const result = queue.then(run);
  queue = result.catch(() => {});
  return result;
}

const read = (): Promise<string> => readFile(FILE, 'utf8').catch(() => '{}');

export const readRaw = (): Promise<string> => locked(read);

export const updateRaw = (change: (raw: string) => string): Promise<void> =>
  locked(async () => {
    const next = change(await read());
    await mkdir(DIR, { recursive: true });
    await writeFile(FILE, next, 'utf8');
  });
