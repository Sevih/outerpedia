import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DEFAULT_LANG, LANGS } from '@/lib/i18n/config';
import { readCuratedJson } from '@datagen/lib/json';

/**
 * Les textes dont l'anglais a changé SANS retraduction, gardés d'un chargement à
 * l'autre : la page ne compare qu'à l'anglais qu'elle a chargé, et oubliait donc
 * au rechargement.
 *
 * La liste est publique, elle ne porte AUCUN texte : par fichier, l'empreinte du
 * couple (anglais, langue, traduction) → celle de l'anglais que la traduction
 * traduit vraiment. Le couple EST l'identité : déplacer un texte ne le perd pas,
 * et retoucher l'un des deux côtés le fait sortir de la liste.
 *
 * Tenue par `commitPaths`, dans le commit de l'enregistrement, en comparant
 * chaque fichier à sa version de `HEAD`. Seul quick la lit.
 */
export const LATE_PATH = 'scripts/quick/late-texts.json';

/** Fichier → { empreinte du couple → empreinte de l'anglais d'origine }. */
type LateList = Record<string, Record<string, string>>;
/** Un texte en retard : son anglais, la langue, sa traduction. */
export type LateText = [en: string, lang: string, text: string];

/** Les fichiers dont une section de quick édite et traduit les textes. */
const TRACKED =
  /^(src\/app\/\[lang\]\/guides\/_contents\/.+|data\/curated\/(events|changelog|characters|gear-reco))\.json$/;

const hash = (...parts: string[]): string =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16);
const pairOf = ([en, lang, text]: LateText): string => hash(en, lang, text);

/**
 * Les couples que le traducteur a rendus depuis que quick tourne : à jour, même
 * quand la traduction n'a pas changé d'une lettre (une coquille de l'anglais).
 */
const confirmed = new Set<string>();

/** Chaque traduction d'un JSON, en face de son anglais ; une liste de puces va puce à puce. */
export function textPairs(node: unknown, out: LateText[] = []): LateText[] {
  if (node === null || typeof node !== 'object') return out;
  const rec = node as Record<string, unknown>;
  const add = (en: unknown, lang: string, text: unknown): void => {
    if (typeof en === 'string' && typeof text === 'string' && en.trim() && text.trim())
      out.push([en.trim(), lang, text.trim()]);
  };
  const en = rec[DEFAULT_LANG];
  for (const lang of LANGS) {
    if (lang === DEFAULT_LANG) continue;
    const text = rec[lang];
    if (Array.isArray(en) && Array.isArray(text)) en.forEach((line, i) => add(line, lang, text[i]));
    else add(en, lang, text);
  }
  for (const value of Object.values(rec)) textPairs(value, out);
  return out;
}

/** Une sortie de git entière (`characters.json` dépasse le tampon par défaut) ; `null` s'il refuse. */
function gitText(args: string[], cwd: string): string | null {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return r.status === 0 ? r.stdout : null;
}

/** Par `cat-file` : `git show` rend une sortie VIDE et un succès pour un chemin absent qui porte `[lang]`. */
function headJson(path: string, cwd: string): unknown {
  const raw = gitText(['cat-file', 'blob', `HEAD:${path}`], cwd);
  return raw === null ? undefined : JSON.parse(raw);
}

/**
 * Les textes d'avant : ceux du fichier dans `HEAD`. Une version de guide qui
 * vient de naître n'y est pas : ses textes viennent de ses sœurs (« ＋ version »
 * en copie une sans committer).
 */
function before(path: string, cwd: string): LateText[] {
  const own = headJson(path, cwd);
  if (own !== undefined) return textPairs(own);
  const version = /^(.+\/versions\/)[^/]+\/([^/]+)$/.exec(path);
  if (!version) return [];
  const [, dir, file] = version;
  const names = gitText(['ls-tree', '-r', '-z', '--name-only', 'HEAD', '--', dir], cwd) ?? '';
  return names
    .split('\0')
    .filter((p) => p.endsWith(`/${file}`))
    .flatMap((p) => textPairs(headJson(p, cwd)));
}

/** Les textes en retard d'un fichier, d'après ceux d'avant et ce qu'on savait déjà. */
function lateOf(now: LateText[], old: LateText[], known: Map<string, string>) {
  const kept = new Set(now.map(pairOf));
  const had = new Set(old.map(pairOf));
  // Les couples défaits : la traduction y est encore, sous un autre anglais.
  const gone = new Map<string, LateText[]>();
  for (const pair of old) {
    if (kept.has(pairOf(pair))) continue;
    const key = hash(pair[1], pair[2]);
    gone.set(key, [...(gone.get(key) ?? []), pair]);
  }
  const out: Record<string, string> = {};
  for (const pair of now) {
    const [en, lang, text] = pair;
    const id = pairOf(pair);
    if (confirmed.has(id) || en === text) continue;
    const carried = known.get(id);
    if (carried) out[id] = carried;
    if (carried || had.has(id)) continue;
    const from = (gone.get(hash(lang, text)) ?? []).map((p) => known.get(pairOf(p)) ?? hash(p[0]));
    // L'anglais remis tel qu'il était : la traduction est de nouveau la sienne.
    if (from.length && !from.includes(hash(en))) out[id] = from[0];
  }
  return out;
}

const write = (list: LateList, cwd: string): void =>
  writeFileSync(resolve(cwd, LATE_PATH), `${JSON.stringify(list, null, 2)}\n`);

/**
 * Met la liste à jour pour les fichiers qui vont être committés ; rend le chemin
 * à joindre au commit, ou rien si elle n'a pas bougé. Part de la liste de `HEAD`,
 * comme les fichiers : un commit raté puis refait donne le même résultat. Un
 * échec ici n'empêche jamais un enregistrement.
 */
export function trackLateTexts(paths: string[], cwd = '.'): string[] {
  const tracked = paths.filter((p) => TRACKED.test(p));
  if (!tracked.length) return [];
  try {
    const list = (headJson(LATE_PATH, cwd) ?? {}) as LateList;
    const known = new Map(Object.values(list).flatMap((texts) => Object.entries(texts)));
    const next: LateList = { ...list };
    for (const path of tracked) {
      const disk = readCuratedJson<unknown>(resolve(cwd, path));
      const late = disk === undefined ? {} : lateOf(textPairs(disk), before(path, cwd), known);
      if (Object.keys(late).length) next[path] = late;
      else delete next[path];
    }
    if (JSON.stringify(next) === JSON.stringify(list)) return [];
    write(next, cwd);
    return [LATE_PATH];
  } catch (e) {
    console.warn(`textes à retraduire non suivis : ${e}`);
    return [];
  }
}

/** Les textes en retard, en clair, pour les pages : relus dans leurs fichiers, jamais écrits. */
export function lateTexts(cwd = '.'): LateText[] {
  try {
    const list = readCuratedJson<LateList>(resolve(cwd, LATE_PATH)) ?? {};
    return Object.entries(list).flatMap(([path, texts]) =>
      textPairs(readCuratedJson<unknown>(resolve(cwd, path))).filter((p) => pairOf(p) in texts),
    );
  } catch {
    return [];
  }
}

/**
 * Le traducteur a rendu `results` pour `texts` : ces couples sont à jour. Ceux que
 * la liste portait en sortent aussitôt : la traduction étant la même, la page
 * n'aura aucun changement à enregistrer. Rend le chemin à committer, ou rien.
 */
export function confirmTranslations(
  texts: string[],
  results: Partial<Record<string, string>>[],
  cwd = '.',
): string[] {
  const ids = texts.flatMap((en, i) =>
    Object.entries(results[i] ?? {}).flatMap(([lang, text]) =>
      text?.trim() ? [pairOf([en.trim(), lang, text.trim()])] : [],
    ),
  );
  for (const id of ids) confirmed.add(id);
  try {
    const list = readCuratedJson<LateList>(resolve(cwd, LATE_PATH)) ?? {};
    const done = new Set(ids);
    let moved = false;
    const next: LateList = {};
    for (const [path, late] of Object.entries(list)) {
      const rest = Object.entries(late).filter(([id]) => !done.has(id));
      moved ||= rest.length < Object.keys(late).length;
      if (rest.length) next[path] = Object.fromEntries(rest);
    }
    if (!moved) return [];
    write(next, cwd);
    return [LATE_PATH];
  } catch {
    return [];
  }
}
