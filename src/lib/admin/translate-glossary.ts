/**
 * Glossaire de l'auto-traduction : les NOMS PROPRES du jeu, imposés à DeepL
 * (un glossaire par paire EN→langue) et rappelés à Haiku.
 *
 * Règle de sevih (11/12, R-012) : un nom propre qui existe dans les tables de
 * traduction du jeu prend la traduction du jeu ; on ne traduit que ce qui n'y
 * est pas. Contenu retenu le 11/12 (R-031) : persos, monstres et boss,
 * équipements (armes, amulettes, talismans, EE), sets, et les skills à
 * PLUSIEURS mots. Pas d'objets ni de modes (abrégés d'interface du jeu : « ATQ »,
 * « Histoire N. »), pas de skills d'un seul mot (Barrier, Madness… : le
 * glossaire remplacerait le mot courant dans la prose). Effets et stats
 * passent par les tags, que le site rend avec les termes du jeu.
 *
 * Un terme n'entre que si une MÊME ligne des tables `Text*` porte exactement ses
 * six langues — la source fait foi, `data/generated` ne sert qu'à le classer.
 * Écartés : un nom anglais traduit de plusieurs façons (ambigu), un terme
 * identique dans les six langues (rien à imposer), un texte balisé.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GAME_LANGS, type LangDict } from '@datagen/lib/lang';
import { loadTable, tablesStamp } from '@datagen/lib/tables';
import { getLangTexts } from '@datagen/lib/text';

/** Les langues cibles d'un glossaire (l'anglais est la source). */
export const GLOSSARY_LANGS = ['jp', 'kr', 'zh', 'fr', 'es'] as const;
export type GlossaryLang = (typeof GLOSSARY_LANGS)[number];

export const GLOSSARY_CATEGORIES = ['character', 'monster', 'equipment', 'set', 'skill'] as const;
export type GlossaryCategory = (typeof GLOSSARY_CATEGORIES)[number];

/** Un nom à classer : sa catégorie et ses six langues (`data/generated`). */
export interface GlossaryCandidate {
  category: GlossaryCategory;
  name: Partial<LangDict>;
}

export interface Glossary {
  /** Par langue cible : les paires `[anglais, traduction du jeu]`, triées. */
  entries: Record<GlossaryLang, Array<[string, string]>>;
  /** Termes retenus par catégorie (la première qui l'a proposé). */
  counts: Record<GlossaryCategory, number>;
  /** Termes écartés, par raison. */
  dropped: { ambiguous: number; identical: number; absent: number; rejected: number };
  /** Empreinte du contenu : un glossaire DeepL se recrée quand elle change. */
  hash: string;
}

/** Un texte qui ne peut pas entrer dans un glossaire DeepL (TSV) ni s'y apparier. */
const UNFIT = /[\t\n\r<>{}[\]]/;

/** Les six langues d'un terme, dans l'ordre de `GAME_LANGS`, ou `null` s'il en manque. */
function tuple(name: Partial<LangDict>): string[] | null {
  const out = GAME_LANGS.map((l) => (name[l] ?? '').trim());
  return out.every(Boolean) ? out : null;
}

/**
 * Le glossaire : les candidats retenus contre les lignes des tables du jeu.
 * Pur — les tests lui passent leurs listes.
 */
export function buildGlossary(
  candidates: Iterable<GlossaryCandidate>,
  gameRows: Iterable<Partial<LangDict>>,
): Glossary {
  const inGame = new Set<string>();
  for (const row of gameRows) {
    const t = tuple(row);
    if (t) inGame.add(t.join('\t'));
  }

  // Par nom anglais (casse ignorée : une entrée DeepL est unique) : ses
  // traductions vues, et la première catégorie qui l'a proposé.
  const byEn = new Map<string, { en: string; tuples: Set<string>; category: GlossaryCategory }>();
  let rejected = 0;
  for (const c of candidates) {
    const t = tuple(c.name);
    if (!t) continue;
    if (c.category === 'skill' && !/\s/.test(t[0])) continue; // un seul mot : hors du contenu
    if (t.some((s) => UNFIT.test(s))) {
      rejected += 1;
      continue;
    }
    const k = t[0].toLowerCase();
    const seen = byEn.get(k) ?? { en: t[0], tuples: new Set<string>(), category: c.category };
    seen.tuples.add(t.join('\t'));
    byEn.set(k, seen);
  }

  const entries = Object.fromEntries(
    GLOSSARY_LANGS.map((l) => [l, []]),
  ) as unknown as Glossary['entries'];
  const counts = Object.fromEntries(GLOSSARY_CATEGORIES.map((c) => [c, 0])) as Record<
    GlossaryCategory,
    number
  >;
  const dropped = { ambiguous: 0, identical: 0, absent: 0, rejected };
  for (const { tuples, category } of byEn.values()) {
    if (tuples.size > 1) {
      dropped.ambiguous += 1;
      continue;
    }
    const key = [...tuples][0];
    const t = key.split('\t');
    if (new Set(t).size === 1) {
      dropped.identical += 1;
      continue;
    }
    if (!inGame.has(key)) {
      dropped.absent += 1;
      continue;
    }
    counts[category] += 1;
    for (const l of GLOSSARY_LANGS) entries[l].push([t[0], t[GAME_LANGS.indexOf(l)]]);
  }
  for (const l of GLOSSARY_LANGS) entries[l].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const hash = createHash('sha1').update(JSON.stringify(entries)).digest('hex').slice(0, 12);
  return { entries, counts, dropped, hash };
}

/** Les paires d'une langue au format TSV de DeepL (`source\tcible` par ligne). */
export const glossaryTsv = (pairs: ReadonlyArray<readonly [string, string]>): string =>
  pairs.map(([en, tr]) => `${en}\t${tr}`).join('\n');

/**
 * Les termes du glossaire présents dans un texte anglais (mot entier, casse
 * respectée), par langue : ce que le repli Haiku reçoit dans son prompt.
 */
export function glossaryTermsIn(
  glossary: Glossary,
  texts: readonly string[],
  langs: readonly GlossaryLang[],
): Array<{ en: string } & Partial<Record<GlossaryLang, string>>> {
  const all = texts.join('\n');
  const found = new Map<string, { en: string } & Partial<Record<GlossaryLang, string>>>();
  for (const l of langs) {
    for (const [en, tr] of glossary.entries[l]) {
      if (!all.includes(en)) continue; // tri rapide avant la regex
      const esc = en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (!new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, 'u').test(all)) continue;
      const row = found.get(en) ?? { en };
      row[l] = tr;
      found.set(en, row);
    }
  }
  return [...found.values()];
}

// --- Lecture du disque -------------------------------------------------------

/** Les tables du jeu qui portent ces noms (les tables de scénario n'en ajoutent pas). */
const TEXT_TABLES = ['TextCharacter', 'TextSkill', 'TextItem', 'TextSystem'];

/** D'où `data/generated` classe chaque nom. */
const SOURCES: Array<{ file: string; category: GlossaryCategory }> = [
  { file: 'characters.json', category: 'character' },
  { file: 'monsters.json', category: 'monster' },
  { file: 'equipment/weapon.json', category: 'equipment' },
  { file: 'equipment/accessory.json', category: 'equipment' },
  { file: 'equipment/talisman.json', category: 'equipment' },
  { file: 'equipment/ee.json', category: 'equipment' },
  { file: 'equipment/sets.json', category: 'set' },
  { file: 'skills.json', category: 'skill' },
  { file: 'monster-skills.json', category: 'skill' },
];

/** Les candidats de `data/generated` (racine : le dépôt où quick tourne). */
export function readGlossaryCandidates(root = process.cwd()): GlossaryCandidate[] {
  const out: GlossaryCandidate[] = [];
  for (const { file, category } of SOURCES) {
    const data = JSON.parse(readFileSync(resolve(root, 'data/generated', file), 'utf8')) as unknown;
    const items = Array.isArray(data) ? data : Object.values(data as Record<string, unknown>);
    for (const it of items) {
      const name = (it as { name?: unknown } | null)?.name;
      if (name && typeof name === 'object') out.push({ category, name: name as Partial<LangDict> });
    }
  }
  return out;
}

let cached: { stamp: string; glossary: Glossary } | null = null;

/**
 * Le glossaire du disque, mémoïsé sur l'empreinte des tables du jeu. `null` (et
 * la raison) quand `.gamedata` ou `data/generated` est illisible : la
 * traduction part alors sans glossaire, et le dit.
 */
export function loadGlossary(): { glossary: Glossary } | { error: string } {
  try {
    const stamp = tablesStamp(TEXT_TABLES);
    if (cached?.stamp === stamp) return { glossary: cached.glossary };
    const rows = TEXT_TABLES.flatMap((t) =>
      loadTable(t).flatMap((r) => {
        const d = getLangTexts(r);
        return d ? [d] : [];
      }),
    );
    const glossary = buildGlossary(readGlossaryCandidates(), rows);
    cached = { stamp, glossary };
    return { glossary };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
