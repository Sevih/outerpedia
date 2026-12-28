/**
 * Glossaire de l'auto-traduction : les NOMS PROPRES du jeu, imposés à DeepL
 * (le nom officiel part dans une balise ignorée, voir `translate-actions.ts`)
 * et rappelés à Haiku dans son prompt.
 *
 * Pas de glossaire DeepL (essais du 11/12) : le compte plafonne un glossaire à
 * 1000 entrées, et même avec lui DeepL rendait Maxwell 麦克斯韦尔 en zh au lieu
 * de 麦克斯威尔. Le nom placé dans la balise ignorée revient exact, sans plafond.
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
  /**
   * Un nom COMPOSÉ (« Resonance Rin » = titre + nom) n'a pas de ligne à lui dans
   * les tables : chacune de ses parties doit y avoir la sienne (R-044).
   */
  parts?: Array<Partial<LangDict>>;
}

export interface Glossary {
  /** Par langue cible : les paires `[anglais, traduction du jeu]`, triées. */
  entries: Record<GlossaryLang, Array<[string, string]>>;
  /** Termes retenus par catégorie (la première qui l'a proposé). */
  counts: Record<GlossaryCategory, number>;
  /** Termes écartés, par raison. */
  dropped: { ambiguous: number; identical: number; absent: number; rejected: number };
}

/**
 * Noms de monstres et d'équipements qui sont aussi des mots anglais courants :
 * en début de phrase (« Trust the healer », « King of the hill »), DeepL
 * recevrait le nom du jeu à la place du mot. Relevés le 11/12 contre un
 * dictionnaire ; les persos restent (un guide les cite comme persos).
 */
const COMMON_WORDS = new Set([
  'Ambush', 'Annihilator', 'Bishop', 'Blockbuster', 'Desperate', 'Eclipse', 'Hound', 'Jackpot',
  'King', 'Knight', 'Overdrive', 'Pike', 'Sidewinder', 'Tempest', 'Thunderer', 'Trust', 'Warrior',
]); // prettier-ignore

/**
 * Noms de skills qui sont aussi des termes de mécanique, écrits avec majuscules
 * dans les guides (« +1 Chain Passive Weakness Gauge Damage », « Core-Fused
 * Passive grants… », « Combat Readiness in Epic Seven ») : la règle de sevih
 * vise les noms propres, pas ces termes (R-040, relevés le 11/12 dans les guides).
 */
const GENERIC_TERMS = new Set([
  'Armor Break', 'Basic First Aid', 'Chain Passive', 'Combat Readiness', 'Core-Fused Passive',
  'Double Tap', 'Elemental Burst', 'Extra Turn', 'Kill Mode', 'Self Heal', 'Weakness Protection',
]); // prettier-ignore

/** Un texte balisé ou sur plusieurs lignes : il ne s'apparie pas à la prose. */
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
  // Un nom composé est validé par ses parties : tuple du nom → tuples des parties.
  const composed = new Map<string, string[]>();
  let rejected = 0;
  for (const c of candidates) {
    const t = tuple(c.name);
    if (!t) continue;
    if (c.category === 'skill' && !/\s/.test(t[0])) continue; // un seul mot : hors du contenu
    if (c.category !== 'character' && (COMMON_WORDS.has(t[0]) || GENERIC_TERMS.has(t[0]))) continue;
    if (t.some((s) => UNFIT.test(s))) {
      rejected += 1;
      continue;
    }
    const k = t[0].toLowerCase();
    const seen = byEn.get(k) ?? { en: t[0], tuples: new Set<string>(), category: c.category };
    seen.tuples.add(t.join('\t'));
    byEn.set(k, seen);
    if (c.parts)
      composed.set(
        t.join('\t'),
        c.parts.map((p) => tuple(p)?.join('\t') ?? ''),
      );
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
    if (!inGame.has(key) && !composed.get(key)?.every((p) => inGame.has(p))) {
      dropped.absent += 1;
      continue;
    }
    counts[category] += 1;
    for (const l of GLOSSARY_LANGS) entries[l].push([t[0], t[GAME_LANGS.indexOf(l)]]);
  }
  for (const l of GLOSSARY_LANGS) entries[l].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return { entries, counts, dropped };
}

/**
 * Termes de mécanique imposés, choisis par sevih (11/12 pour « Skill Chain » ;
 * 28/12 pour les autres et pour « attaque conjointe ») : repérés sans casse et au
 * pluriel (« skill chains »), à la différence des noms. Forme du jeu la plus
 * fréquente dans ses textes ; en fr et en es, où le jeu abrège, sa forme en toutes
 * lettres, avec son pluriel. `en` : les façons de le dire en anglais.
 *
 * Laissés au traducteur (même accord) : Buff, Debuff, Enraged, Break, et « Starter »,
 * « Finisher », « Companion » seuls, qui ont un sens courant.
 */
const MECHANIC_TERMS: Array<{
  en: string[];
  tr: Record<'jp' | 'kr' | 'zh', string> & Record<'fr' | 'es', [one: string, many: string]>;
}> = [
  {
    en: ['Skill Chain', 'Chain Skill', 'Chain Attack'],
    tr: {
      jp: 'チェーンスキル',
      kr: '스킬 체인',
      zh: '连携技能',
      fr: ['chaîne de compétences', 'chaînes de compétences'],
      es: ['cadena de habilidades', 'cadenas de habilidades'],
    },
  },
  {
    en: ['Dual Attack'],
    tr: {
      jp: '連携',
      kr: '협공',
      zh: '夹攻',
      fr: ['attaque conjointe', 'attaques conjointes'],
      es: ['ataque dual', 'ataques duales'],
    },
  },
  {
    en: ['Extra Turn'],
    tr: {
      jp: '追加ターン',
      kr: '추가 턴',
      zh: '额外回合',
      fr: ['tour supplémentaire', 'tours supplémentaires'],
      es: ['turno extra', 'turnos extra'],
    },
  },
  {
    en: ['Cooldown'],
    tr: {
      jp: 'スキルターン',
      kr: '쿨타임',
      zh: '冷却时间',
      fr: ['temps de recharge', 'temps de recharge'],
      es: ['tiempo de recarga', 'tiempos de recarga'],
    },
  },
  {
    en: ['Weakness Gauge'],
    tr: {
      jp: 'WG',
      kr: 'WG',
      zh: 'WG',
      fr: ['jauge de faiblesse', 'jauges de faiblesse'],
      es: ['barra de debilidad', 'barras de debilidad'],
    },
  },
  {
    en: ['Ultimate Skill', 'Ultimate'],
    tr: {
      jp: '必殺スキル',
      kr: '필살기',
      zh: '必杀技',
      fr: ['compétence ultime', 'compétences ultimes'],
      es: ['habilidad definitiva', 'habilidades definitivas'],
    },
  },
  {
    en: ['Fixed Damage'],
    tr: {
      jp: '固定ダメージ',
      kr: '고정 피해',
      zh: '固定伤害',
      fr: ['dégâts fixes', 'dégâts fixes'],
      es: ['daño fijo', 'daños fijos'],
    },
  },
  {
    en: ['Chain Starter'],
    tr: {
      jp: 'チェーン(初手)',
      kr: '체인 스타터',
      zh: '连携起始',
      fr: ['démarreur de chaîne', 'démarreurs de chaîne'],
      es: ['inicial de cadena', 'iniciales de cadena'],
    },
  },
  {
    en: ['Chain Companion'],
    tr: {
      jp: 'チェーン(汎用)',
      kr: '체인 컴패니언',
      zh: '连携自由',
      fr: ['compagnon de chaîne', 'compagnons de chaîne'],
      es: ['compañero de cadena', 'compañeros de cadena'],
    },
  },
  {
    en: ['Chain Finisher'],
    tr: {
      jp: 'チェーン(トドメ)',
      kr: '체인 피니셔',
      zh: '连携收尾',
      fr: ['finisseur de chaîne', 'finisseurs de chaîne'],
      es: ['finalizador de cadena', 'finalizadores de cadena'],
    },
  },
];

/** Les termes FÉMININS au singulier : le mot collé devant s'y accorde (`agreeFeminine`). */
const FEMININE: Partial<Record<GlossaryLang, ReadonlySet<string>>> = {
  fr: new Set([
    'chaîne de compétences',
    'attaque conjointe',
    'jauge de faiblesse',
    'compétence ultime',
  ]),
  es: new Set(['cadena de habilidades', 'barra de debilidad', 'habilidad definitiva']),
};

/** Masculin → féminin, le mot collé devant un terme. Liste fermée. */
const FEMININE_WORDS: Partial<Record<GlossaryLang, Record<string, string>>> = {
  fr: { son: 'sa', le: 'la', un: 'une', du: 'de la', ce: 'cette', cet: 'cette', au: 'à la' },
  es: { el: 'la', un: 'una', del: 'de la', al: 'a la' },
};
/** Les mêmes en français devant une voyelle (« attaque conjointe ») : `son` y reste, l'article s'élide, en apostrophe droite comme nos textes. */
// prettier-ignore
const FEMININE_ELIDED: Record<string, string> = {
  sa: 'son', le: "l'", la: "l'", un: 'une', du: "de l'", ce: 'cette', cet: 'cette', au: "à l'",
};

/**
 * Le mot `word` tel qu'il s'écrit devant `term`, avec le blanc qui suit (aucun
 * après une élision) ; `null` : rien à changer. DeepL ne peut pas toucher au terme
 * imposé, et garde parfois le genre du mot qu'il aurait choisi (« son compétence
 * ultime »).
 */
export function agreeFeminine(word: string, term: string, lang: GlossaryLang): string | null {
  if (!FEMININE[lang]?.has(term)) return null;
  const words = lang === 'fr' && /^[aeiouéèê]/i.test(term) ? FEMININE_ELIDED : FEMININE_WORDS[lang];
  const next = words?.[word.toLowerCase()];
  if (!next) return null;
  const cased = /^\p{Lu}/u.test(word) ? next[0].toUpperCase() + next.slice(1) : next;
  return cased.endsWith("'") ? cased : `${cased} `;
}

/** Un motif sans casse, pluriel en s admis (« Skill Chain » → skill chain, Skill Chains…). */
const looseSource = (en: string): string =>
  [...en]
    .map((c) =>
      /[a-z]/i.test(c)
        ? `[${c.toLowerCase()}${c.toUpperCase()}]`
        : c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
    )
    .join('') + '(?:[sS])?';

/** Le repérage des noms d'une langue : une regex et la traduction officielle de chaque nom. */
export interface GlossaryMatcher {
  re: RegExp;
  official: Map<string, string>;
  /** La traduction imposée d'un texte repéré par `re` (nom exact, ou terme de mécanique sans casse). */
  lookup: (match: string) => string | undefined;
}

const matchers = new WeakMap<Glossary, Map<GlossaryLang, GlossaryMatcher | null>>();

/**
 * Les noms du glossaire d'une langue, repérés en mot entier et casse respectée
 * (« Rin » oui, « Rinse » non) ; le plus long l'emporte (« Lightning Storm »
 * avant un « Storm » qui serait aussi un nom). `null` si la langue n'a aucun terme.
 */
export function glossaryMatcher(glossary: Glossary, lang: GlossaryLang): GlossaryMatcher | null {
  let byLang = matchers.get(glossary);
  if (!byLang) matchers.set(glossary, (byLang = new Map()));
  if (byLang.has(lang)) return byLang.get(lang) ?? null;
  const pairs = glossary.entries[lang];
  const mechanic = MECHANIC_TERMS.flatMap(({ en, tr }) => en.map((x) => ({ en: x, tr: tr[lang] })));
  // Le plus long d'abord, noms et termes mêlés : « Ultimate Skill » avant « Ultimate ».
  const alts = [
    ...mechanic.map(({ en }) => ({ en, source: looseSource(en) })),
    ...pairs.map(([en]) => ({ en, source: en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') })),
  ]
    .sort((a, b) => b.en.length - a.en.length)
    .map((x) => x.source);
  const official = new Map(pairs);
  const loose = new Map(
    mechanic.flatMap(({ en, tr }) => {
      const [one, many] = typeof tr === 'string' ? [tr, tr] : tr;
      return [
        [en.toLowerCase(), one],
        [`${en.toLowerCase()}s`, many],
      ];
    }),
  );
  const m = alts.length
    ? {
        re: new RegExp(`(?<![\\p{L}\\p{N}])(?:${alts.join('|')})(?![\\p{L}\\p{N}])`, 'gu'),
        official,
        lookup: (match: string) => official.get(match) ?? loose.get(match.toLowerCase()),
      }
    : null;
  byLang.set(lang, m);
  return m;
}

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
    const m = glossaryMatcher(glossary, l);
    if (!m) continue;
    for (const [en] of all.matchAll(m.re)) {
      const row = found.get(en) ?? { en };
      row[l] = m.lookup(en);
      found.set(en, row);
    }
  }
  return [...found.values()].sort((a, b) => (a.en < b.en ? -1 : a.en > b.en ? 1 : 0));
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

/**
 * Le nom complet d'un perso à titre, tel que le site l'affiche
 * (`characterDisplayName` : « titre nom », titre = « Core Fusion » ou le surnom
 * quand `showNickName`), ou `null` sans titre. Imposé avant le nom nu, plus
 * court : sans lui, DeepL traduisait le titre librement et le séparait du nom
 * (kr « 레조넌스 … 린는 », jp « レゾナンスのリン », R-044).
 */
function titledCharacter(
  it: unknown,
  fusionTitle: Partial<LangDict> | undefined,
): GlossaryCandidate | null {
  const c = (it ?? {}) as { name?: Partial<LangDict>; nickname?: Partial<LangDict>; showNickName?: boolean; originalCharacter?: string }; // prettier-ignore
  const title = c.originalCharacter ? fusionTitle : c.showNickName ? c.nickname : undefined;
  if (!c.name || !title) return null;
  const name = Object.fromEntries(
    GAME_LANGS.map((l) => [
      l,
      title[l]?.trim() && c.name?.[l]?.trim() ? `${title[l].trim()} ${c.name[l].trim()}` : '',
    ]),
  ) as Partial<LangDict>;
  return { category: 'character', name, parts: [title, c.name] };
}

/** Les candidats de `data/generated` (racine : le dépôt où quick tourne). */
export function readGlossaryCandidates(root = process.cwd()): GlossaryCandidate[] {
  const out: GlossaryCandidate[] = [];
  const glossaries = JSON.parse(
    readFileSync(resolve(root, 'data/generated/glossaries.json'), 'utf8'),
  ) as { fusionTitle?: Partial<LangDict> };
  for (const { file, category } of SOURCES) {
    const data = JSON.parse(readFileSync(resolve(root, 'data/generated', file), 'utf8')) as unknown;
    const items = Array.isArray(data) ? data : Object.values(data as Record<string, unknown>);
    for (const it of items) {
      const { name, type } = (it ?? {}) as { name?: unknown; type?: unknown };
      // Les lignes d'amélioration de burst (`burst_1` à `burst_3`) sont rangées
      // sous `name` mais décrivent un effet (« Increases damage », « Extra
      // Turn ») : ce ne sont pas des noms propres (R-040).
      if (category === 'skill' && typeof type === 'string' && type.startsWith('burst')) continue;
      if (name && typeof name === 'object') out.push({ category, name: name as Partial<LangDict> });
      const titled = category === 'character' ? titledCharacter(it, glossaries.fusionTitle) : null;
      if (titled) out.push(titled);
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
