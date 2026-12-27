/**
 * getNews automatique (A93) : au démarrage de quick, puis toutes les 6 h tant
 * qu'il tourne, par le MÊME chemin que le bouton « Get news » (`newsPlan` +
 * `runGesture`, donc le même verrou et le même journal).
 *
 * UN SEUL poste la porte : le premier de la table `QUICK_MACHINES` (la même sur
 * les deux PC). Deux quick allumés committeraient chacun les mêmes notes sur leur
 * `main`, qui divergeraient. Sans table, un poste seul : il la porte.
 *
 * Variable d'environnement : `QUICK_AUTO_NEWS=1` force la tâche, `0` la coupe.
 * Sans elle, elle ne tourne pas non plus quand quick est lancé avec `QUICK_PORT`
 * (un lot ou un banc isolé). Un quick de banc ou de lot pose `QUICK_AUTO_NEWS=0`
 * par précaution.
 *
 * Un travail déjà en cours : le tour est reporté de 5 minutes (le plus simple,
 * sans file). Le commit automatique de `get-news.ts` n'a lieu que sur `main`
 * avec un index vide ; sinon le tour passe `--no-commit`.
 */
import { execFileSync } from 'node:child_process';
import { hostname } from 'node:os';
import { machineOf } from './machine';
import { busyRefusal, newsPlan, runGesture, type Plan } from './patch';

export const AUTO_NEWS_EVERY_MS = 6 * 3600_000;
export const AUTO_NEWS_RETRY_MS = 5 * 60_000;

/** La tâche tourne-t-elle ? Pur : nom d'hôte, environnement. */
export function autoNewsEnabled(host: string, env: Record<string, string | undefined>): boolean {
  const forced = env.QUICK_AUTO_NEWS?.trim();
  if (forced === '1') return true;
  if (forced === '0') return false;
  if (env.QUICK_PORT) return false;
  return !env.QUICK_MACHINES?.trim() || machineOf(host, env.QUICK_MACHINES).rank === 0;
}

/** Le tour peut-il committer ? Seulement sur `main` avec un index vide. */
export function autoNewsCommits(branch: string, stagedFiles: string): boolean {
  return branch === 'main' && stagedFiles.trim() === '';
}

export function autoNewsPlan(branch: string, stagedFiles: string): Plan {
  return newsPlan({ noCommit: !autoNewsCommits(branch, stagedFiles) });
}

function gitOut(args: string[]): string {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return 'ERREUR';
  }
}

export interface AutoNewsDeps {
  busy: () => boolean;
  branch: () => string;
  staged: () => string;
  run: (plan: Plan, report: (line: string) => void) => Promise<{ ok: boolean }>;
  log: (line: string) => void;
}

const realDeps: AutoNewsDeps = {
  busy: () => busyRefusal() !== null,
  branch: () => gitOut(['rev-parse', '--abbrev-ref', 'HEAD']).trim(),
  staged: () => gitOut(['diff', '--cached', '--name-only']),
  run: (plan, report) => runGesture(plan, report),
  log: (line) => console.log(line),
};

/** Un tour. Rend le délai avant le suivant. */
export async function autoNewsTick(deps: AutoNewsDeps = realDeps): Promise<number> {
  if (deps.busy()) {
    deps.log('getNews automatique : un travail tourne, reporté de 5 min.');
    return AUTO_NEWS_RETRY_MS;
  }
  const branch = deps.branch();
  const staged = deps.staged();
  const plan = autoNewsPlan(branch, staged);
  if (plan.args.includes('--no-commit'))
    deps.log(
      `getNews automatique : pas de commit (branche « ${branch} », index ${
        staged.trim() === '' ? 'vide' : 'non vide'
      }), fichiers écrits seulement.`,
    );
  else deps.log('getNews automatique : lancement (commit des notes de patch si elles changent).');
  const out = await deps.run(plan, (l) => deps.log(`  ${l}`));
  deps.log(`getNews automatique : ${out.ok ? 'terminé' : 'échec'}.`);
  return AUTO_NEWS_EVERY_MS;
}

/** Lance la boucle (premier tour tout de suite). Rend de quoi l'arrêter. */
export function startAutoNews(
  host: string = hostname(),
  env: Record<string, string | undefined> = process.env,
  deps: AutoNewsDeps = realDeps,
): (() => void) | null {
  if (!autoNewsEnabled(host, env)) return null;
  let timer: NodeJS.Timeout | undefined;
  const loop = async (): Promise<void> => {
    let next = AUTO_NEWS_EVERY_MS;
    try {
      next = await autoNewsTick(deps);
    } catch (e: unknown) {
      deps.log(`getNews automatique : ${String(e)}`);
    }
    timer = setTimeout(() => void loop(), next);
    timer.unref();
  };
  timer = setTimeout(() => void loop(), 0);
  return () => clearTimeout(timer);
}
