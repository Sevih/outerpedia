import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Les `meta.json` des guides : le périmètre du site en lit `bossId`. Hors Next
 * (quick), rien ne recompile quand l'un change — quick en écrit lui-même — : ils
 * entrent dans l'empreinte comme les autres sources.
 */
export function guideMetaPaths(): string[] {
  const root = resolve('src/app/[lang]/guides/_contents');
  const dirs = (dir: string) =>
    readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => resolve(dir, e.name));
  try {
    return dirs(root)
      .flatMap(dirs)
      .map((dir) => resolve(dir, 'meta.json'));
  } catch {
    return [];
  }
}
