import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { runCommand } from '@/lib/admin/run-command';
import { readCuratedJson } from '@datagen/lib/json';
import { whenUnlocked } from '../../git-retry';
import type { ComicsDeps } from './comics';
import { type Outcome, type Report, journal, pushAssets } from './common';
import { trackLateTexts } from './late-texts';
import { textWarning } from './text-warning';

// ---------------------------------------------------------------- git --------

/** Où en est la branche par rapport à son amont — ce que montre « Pousser ». */
export interface GitState {
  branch: string;
  /** Commits locaux à pousser ; `null` quand la branche n'a pas d'amont. */
  ahead: number | null;
  /** Commits de l'amont absents d'ici, d'après le DERNIER fetch (cf. `gitState`). */
  behind: number;
}

/** `git` dans `cwd` (défaut : le dépôt, d'où quick est lancé), sortie et statut. */
export function git(args: string[], cwd?: string): { ok: boolean; out: string } {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() };
}

/**
 * `git` dont la sortie standard reste BRUTE : pour `status --porcelain -z`, où
 * le `trim()` de `git()` mangerait l'espace de tête du premier enregistrement
 * (` M src/…` → `M src/…`, puis `slice(3)` → `rc/…`).
 */
export function gitRaw(args: string[], cwd?: string): { ok: boolean; out: string } {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  return { ok: r.status === 0, out: r.stdout ?? '' };
}

/**
 * L'amont relu (`git fetch`), pourquoi rien ne doit partir d'ici : ce poste est en
 * retard, ou GitHub n'a pas répondu et on n'en sait rien. `null` : à jour, ou une
 * branche sans amont, qui n'a rien à comparer.
 */
export async function upstreamRefusal(cwd?: string): Promise<string | null> {
  const { branch, ahead } = gitState(cwd);
  if (ahead === null) return null;
  const fetched = await runCommand('git', ['fetch'], { cwd, timeoutMs: FETCH_TIMEOUT_MS });
  if (!fetched.ok)
    return `GitHub injoignable, retard non contrôlé : rien n’est parti. ${(fetched.stderr || fetched.error || '').trim()}`.trim();
  const { behind } = gitState(cwd);
  return behind
    ? `la branche ${branch} a ${commits(behind)} de retard sur l’amont : rien n’est parti`
    : null;
}

const commits = (n: number): string => `${n} commit${n > 1 ? 's' : ''}`;

/**
 * La branche courante et son écart à l'amont (`@{u}`), SANS `git fetch` : aucun
 * réseau ici, l'en-tête de la page le demande à chaque chargement. `behind` est
 * donc ce que le dépôt SAIT — un commit poussé d'ailleurs depuis le dernier
 * fetch ne s'y voit pas, c'est le refus de `git push` qui le dira.
 */
export function gitState(cwd?: string): GitState {
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'], cwd).out;
  const gap = git(['rev-list', '--left-right', '--count', '@{u}...HEAD'], cwd);
  if (!gap.ok) return { branch, ahead: null, behind: 0 };
  // À gauche ce que l'amont a de plus, à droite ce que `HEAD` a de plus.
  const [behind, ahead] = gap.out.split(/\s+/).map(Number);
  return { branch, ahead, behind };
}

/**
 * Committe des chemins EXPLICITES (jamais `git add -A` : un dossier entier
 * embarquerait le travail en cours d'à côté — cf. CONVENTIONS.md), et ne pousse
 * JAMAIS : un enregistrement est un commit local, qui se défait, et « Pousser »
 * (`pushMain`) envoie d'un coup ceux qui attendent. La dernière ligne du
 * journal en donne le compte, suivie d'un avertissement si un texte enregistré
 * sera refusé par les tests (`textWarning`).
 *
 * Le commit emporte aussi la liste des textes à retraduire quand l'enregistrement
 * la change (`late-texts.ts`).
 *
 * Le commit ne porte QUE ces chemins : `git commit -- <chemins>` prend leur
 * contenu dans l'arbre de travail et laisse le reste de l'index tel quel. Un
 * fichier indexé au terminal pendant que quick tourne ne part donc pas avec
 * l'enregistrement, et reste indexé. Le `git add` d'avant ne sert qu'aux
 * fichiers NOUVEAUX — un pathspec ne connaît que ce que git suit déjà — et
 * « rien à committer » se juge sur ces chemins contre `HEAD`, pas sur l'index
 * entier : ce qui est indexé à côté ne fait pas croire qu'il y a quelque chose.
 *
 * Le pre-commit est sauté (`--no-verify`) SEULEMENT quand tous les chemins sont
 * du JSON de données : il ne fait qu'y passer prettier, or `writeJson` écrit
 * déjà le format canonique prettier (cf. `formatJson`). Dès qu'un chemin n'est
 * pas un `.json`, les hooks tournent — sur un index TEMPORAIRE (celui d'un
 * commit par pathspec), où ils ne voient d'indexé que ces chemins.
 */
export function commitPaths(
  given: string[],
  message: string,
  report?: Report,
  cwd?: string,
): Outcome {
  const j = journal(report);
  // Sans chemin, `git commit --` committerait l'index entier.
  if (!given.length) return { ok: true, log: ['git : rien à committer.'] };
  const paths = [...given, ...trackLateTexts(given, cwd)];

  // Les fichiers sont DÉJÀ écrits : sans commit, la page ne voit plus de
  // changement et n'a rien à renvoyer. La commande à taper, donc.
  const byHand = `écrit sur le disque, pas committé — au terminal : git add ${paths.join(' ')} && git commit -m "${message}" -- ${paths.join(' ')}`;
  const add = whenUnlocked(() => git(['add', '--', ...paths], cwd));
  if (!add.ok) return { ok: false, log: [`git add a échoué : ${add.out}`, byHand] };

  // Ces chemins pareils à `HEAD` = rien à dire (re-sauvegarde à l'identique) :
  // pas une erreur.
  if (git(['diff', '--quiet', 'HEAD', '--', ...paths], cwd).ok)
    return { ok: true, log: ['git : rien à committer.'] };

  const dataOnly = paths.every((p) => p.endsWith('.json'));
  const commit = whenUnlocked(() =>
    git(['commit', ...(dataOnly ? ['--no-verify'] : []), '-m', message, '--', ...paths], cwd),
  );
  if (!commit.ok) return { ok: false, log: [`git commit a échoué : ${commit.out}`, byHand] };
  // Ce qu'un hook ré-indexe (prettier, `stage_fixed`) entre dans le commit par
  // l'index temporaire, pas dans le vrai, qui garderait la version d'AVANT le
  // formatage — indexée, donc prête à le défaire. On réaligne ces chemins.
  if (!dataOnly) git(['add', '--', ...paths], cwd);
  j.done(`git : ${message}`);

  const { branch, ahead } = gitState(cwd);
  j.done(
    ahead === null
      ? `committé — la branche ${branch} n’a pas d’amont : rien à pousser d’ici.`
      : `committé — ${commits(ahead)} à pousser (bouton « Pousser »).`,
  );
  // En dernier : le journal replié ne montre que cette ligne.
  for (const line of textWarning(paths, cwd)) j.done(line);
  return { ok: true, log: j.lines };
}

const NEWS_PATH = 'data/patch-notes/posts.json';
const PUSHED_PATH = 'datagen/assets/pushed.json';

/** Ce qu'`assets:push` écrit : l'état de R2 et la version du jeu envoyée (absente d'un vieux dépôt). */
export const pushedStatePaths = (cwd = '.'): string[] =>
  [PUSHED_PATH, 'datagen/assets/pushed-version.json'].filter((p) => existsSync(resolve(cwd, p)));

/** Ce que R2 porte d'après le dernier envoi : clé → empreinte. */
const pushedAssets = (cwd?: string): Record<string, string> =>
  readCuratedJson<Record<string, string>>(resolve(cwd ?? '.', PUSHED_PATH)) ?? {};

/** Ce qu'un envoi a mis sur R2, par dossier : `images/patch-notes 3, images/ui/skills 1`. */
function sentByFolder(before: Record<string, string>, after: Record<string, string>): string {
  const count = new Map<string, number>();
  for (const [key, hash] of Object.entries(after)) {
    if (before[key] === hash) continue;
    const folder = key.slice(0, Math.max(key.lastIndexOf('/'), 0)) || key;
    count.set(folder, (count.get(folder) ?? 0) + 1);
  }
  return [...count].map(([folder, n]) => `${folder} ${n}`).join(', ');
}

/**
 * Les images de notes de patch que les commits en attente AJOUTENT et que R2 n'a
 * pas : `getNews` les laisse dans le staging, seul `assets:push` les envoie.
 * `here` : dans ce staging, donc à envoyer ; `lost` : nulle part sur ce poste.
 */
function unsentNewsImages(cwd?: string): { here: string[]; lost: string[] } {
  const keys = (rev: string): string[] =>
    gitRaw(['show', `${rev}:${NEWS_PATH}`], cwd).out.match(/images\/patch-notes\/[\w.-]+/g) ?? [];
  const none = { here: [], lost: [] };
  if (git(['diff', '--quiet', '@{u}', 'HEAD', '--', NEWS_PATH], cwd).ok) return none;
  const online = new Set(keys('@{u}'));
  const root = cwd ?? '.';
  const sent = pushedAssets(cwd);
  const missing = [...new Set(keys('HEAD'))].filter((k) => !online.has(k) && !(k in sent));
  const local = (k: string): boolean => existsSync(resolve(root, '.assets-staging', k));
  return { here: missing.filter(local), lost: missing.filter((k) => !local(k)) };
}

const FETCH_TIMEOUT_MS = 30_000;
/** Le pre-push joue trois typechecks : une minute d'ordinaire, bien plus sur une machine chargée. */
const PUSH_TIMEOUT_MS = 10 * 60_000;
const PULL_FIRST = 'Corriger avec `git pull --rebase` puis « Pousser » de nouveau.';

/**
 * « Pousser » : `git push` de la branche courante, avec tous les commits que
 * les gestes y ont laissés.
 *
 * PAS de « [skip ci] » (décision Sevih) : R2 met bien la donnée vive en ligne
 * sans build, mais le site DÉPLOYÉ en garde des copies cuites — le repli
 * committé des 4-comics, les pages qui lisent les coupons au rendu. Sauter le
 * build les laissait en retard jusqu'au prochain push sans rapport,
 * c'est-à-dire diverger en silence. Le déploiement part donc avec le push.
 *
 * Le pre-push (un `tsc --noEmit` triple, une minute) suit la règle du
 * pre-commit, calculée sur ce qui part : sauté quand les commits en attente ne
 * touchent que du `.json`, qu'aucun type ne peut casser ; sinon il tourne, et
 * le journal le dit AVANT.
 *
 * Un refus ne perd rien : les commits restent locaux. Le cas courant est une
 * branche en retard — le `git pull --rebase` se fait au terminal, pas d'ici.
 * L'amont est donc relu d'abord : le retard se dit avant la minute du typecheck,
 * et un GitHub injoignable arrête tout avant l'envoi des images.
 *
 * Les images AVANT le texte : des notes de patch en attente dont les images ne
 * sont que dans le staging seraient en ligne avec des 404. Elles partent d'abord
 * (`assets:push --only`, incrémental), et leur envoi raté arrête le push. Le reste
 * du staging attend `pnpm commit` : le journal dit ce qui est parti.
 *
 * Asynchrone et bornée (`runCommand`) : la page et les autres gestes vivent
 * pendant la minute du typecheck, et un git muet ne tient pas quick indéfiniment.
 */
export async function pushMain(
  report?: Report,
  cwd?: string,
  sendAssets: ComicsDeps['pushAssets'] = pushAssets,
): Promise<Outcome> {
  const j = journal(report);

  const { branch, ahead } = gitState(cwd);
  if (ahead === null)
    return { ok: false, log: [`la branche ${branch} n’a pas d’amont : rien à pousser d’ici.`] };
  if (!ahead) return { ok: true, log: ['rien à pousser.'] };

  j.doing('git fetch');
  const refusal = await upstreamRefusal(cwd);
  if (refusal) {
    const late = refusal.endsWith('rien n’est parti');
    return {
      ok: false,
      log: late ? [`${refusal} (${commits(ahead)} en local).`, PULL_FIRST] : [refusal],
    };
  }

  const images = unsentNewsImages(cwd);
  if (images.lost.length)
    j.done(
      `attention : ${images.lost.length} image(s) de notes de patch ni sur R2 ni sur ce poste — elles manqueront en ligne.`,
    );
  if (images.here.length) {
    j.doing(`envoi sur R2 : ${images.here.length} image(s) de notes de patch`);
    const before = pushedAssets(cwd);
    const push = await sendAssets('images/patch-notes/');
    if (!push.ok)
      return {
        ok: false,
        log: [
          ...j.lines,
          `images des notes de patch non envoyées, rien n’est poussé : ${push.error}`,
        ],
      };
    const commit = commitPaths(
      pushedStatePaths(cwd),
      'chore(assets): images des notes de patch',
      undefined,
      cwd,
    );
    if (!commit.ok) return { ok: false, log: [...j.lines, ...commit.log] };
    j.done(`parti sur R2 : ${sentByFolder(before, pushedAssets(cwd)) || 'rien de neuf'}.`);
  }

  const dataOnly = git(['diff', '--name-only', '@{u}..HEAD'], cwd)
    .out.split('\n')
    .filter(Boolean)
    .every((p) => p.endsWith('.json'));
  j.doing(dataOnly ? 'git push' : 'pre-push : typecheck… (une minute), puis git push');
  const push = await runCommand('git', ['push', ...(dataOnly ? ['--no-verify'] : [])], {
    cwd,
    timeoutMs: PUSH_TIMEOUT_MS,
  });
  if (!push.ok)
    return {
      ok: false,
      log: [
        `git push a échoué (${commits(ahead)} ${ahead > 1 ? 'restent' : 'reste'} en local) : ${[push.stdout, push.stderr, push.error].filter(Boolean).join('\n').trim()}`,
        PULL_FIRST,
      ],
    };
  j.done('poussé — la CI build et déploie.');
  return { ok: true, log: j.lines };
}
