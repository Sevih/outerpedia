import { gearSelectOptions, type GearOption } from '@/lib/admin/gear-options';
import { previewGearReco } from '@/lib/admin/gear-preview-actions';
import { expandBuild } from '@/lib/admin/gear-preset-resolve';
import { upsertGearReco } from '@/lib/admin/gear-reco-store';
import { autoTranslate } from '@/lib/admin/translate-actions';
import { characterDisplayName, getCharacterListItems } from '@/lib/data/characters';
import {
  getAmuletFamilies,
  getSetViews,
  getTalismanFamilies,
  getWeaponFamilies,
  resolvePassives,
  type GearFamily,
} from '@/lib/data/equipment';
import { loadGearPresets, loadGearReco } from '@/lib/data/gear-reco';
import { RECO_WORDS } from '@/lib/data/reco-api';
import { buildName } from '@/lib/gear-build-name';
import { DEFAULT_LANG, LANGS, type Lang } from '@/lib/i18n/config';
import { TAG_REGEX, checkText } from '@/lib/parse-text';
import { normalizeReactor, REACTOR_LINES, STAT_ICON } from '@/lib/stats';
import { getChaosModuleFile } from '@/lib/data/equipment-chaos';
import type { GearBuild, GearPresets } from '@contracts';
import { BUILD_TAGS, validateGearBuilds } from '@datagen/curated/gear-reco';
import { NOTE_LANGS, type Outcome, type Report, journal, sameJson } from './common';
import { commitPaths } from './git';

// ------------------------------------------------------------- gear reco -----

/** Le seul fichier que le sous-onglet « Gear reco » de la fiche écrit et committe. */
export const GEAR_RECO_PATH = 'data/curated/gear-reco.json';

/** Où une erreur se montre dans un build. */
export type GearSlot =
  | 'tags'
  | 'weapons'
  | 'amulets'
  | 'talismans'
  | 'sets'
  | 'substats'
  | 'reactor'
  | 'module'
  | 'note';

const GEAR_SLOT_LABELS: Record<GearSlot, string> = {
  tags: 'nom',
  weapons: 'armes',
  amulets: 'amulettes',
  talismans: 'talismans',
  sets: 'sets',
  substats: 'substats',
  reactor: 'réacteur',
  module: 'module',
  note: 'note',
};

/**
 * Une erreur située : `build` est le rang dans la liste envoyée (`null` quand
 * elle ne tient à aucun build), `index` celui de la pièce ou du combo dans son
 * slot. La page s'en sert pour cercler l'endroit.
 */
export interface GearIssue {
  build: number | null;
  slot?: GearSlot;
  index?: number;
  message: string;
}

/** Ce qu'un build a le droit de citer : les ids des sélecteurs et les presets. */
export interface GearCatalog {
  weapons: ReadonlySet<string>;
  amulets: ReadonlySet<string>;
  talismans: ReadonlySet<string>;
  sets: ReadonlySet<string>;
  presets: GearPresets;
  /** Les effets de Module Chaos (`UO_MODULE_*`) → la classe de leur module. */
  moduleEffects: ReadonlyMap<string, string>;
}

/** Un effet de Module Chaos, tel que l'éditeur le propose. */
export interface ModuleEffectOption {
  id: string;
  class: string;
  /** Sa description anglaise au plus fort palier (niveau 1), sans balises de couleur. */
  label: string;
}

/**
 * Les effets de Module Chaos, un par id, dans l'ordre du jeu : chaque module
 * ne porte qu'un effet, tiré dans le groupe de sa classe (`chaos-module.json`).
 * Le libellé vient du groupe le plus large de l'effet (le module Legendary),
 * au niveau 1, le plus fort.
 */
export function moduleEffectOptions(): ModuleEffectOption[] {
  const file = getChaosModuleFile();
  const classOf = new Map(file.items.map((it) => [it.optionGroup, it.class]));
  const groups = Object.entries(file.groups).sort(([, a], [, b]) => b.length - a.length);
  const out = new Map<string, ModuleEffectOption>();
  for (const [group, options] of groups) {
    const cls = classOf.get(group);
    if (!cls) continue;
    for (const o of [...options].sort((a, b) => a.level - b.level)) {
      if (out.has(o.effect)) continue;
      const label = (o.desc.en ?? '').replace(/<\/?color[^>]*>/g, '');
      out.set(o.effect, { id: o.effect, class: cls, label });
    }
  }
  return [...out.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function gearCatalog(): GearCatalog {
  const options = gearSelectOptions();
  const ids = (list: GearOption[]): Set<string> => new Set(list.map((o) => o.id));
  return {
    weapons: ids(options.weapons),
    amulets: ids(options.amulets),
    talismans: ids(options.talismans),
    sets: ids(options.sets),
    presets: loadGearPresets(),
    moduleEffects: new Map(moduleEffectOptions().map((o) => [o.id, o.class])),
  };
}

/**
 * Ce que la tuile d'une pièce montre en plus de son icône (`EquipmentIcon`,
 * côté site), par id d'option : le grade (son cadre de rareté), le dernier
 * palier d'étoiles, l'icône d'effet — celle du PREMIER palier de passif, comme
 * `toGearRows` de la page /equipment — et, pour un talisman, son type de
 * points. Une famille à variantes de classe (Briareos, Gorgon) rend une entrée
 * par variante, sous son id et avec SON passif : les ids de `familyOptions`
 * (`gear-options.ts`), auxquels ces faits se joignent.
 */
function gearTileFacts(families: GearFamily[]) {
  const effect = (refs: GearFamily['passives']) =>
    resolvePassives(refs, 'en')[0]?.icon || undefined;
  return new Map(
    families.flatMap((f) => {
      const base = { grade: f.grade, star: f.stars.at(-1), mode: f.mode };
      return f.classPassives?.length
        ? f.classPassives.map((v) => [v.id, { ...base, overlayIcon: effect(v.passives) }] as const)
        : [[f.id, { ...base, overlayIcon: effect(f.passives) }] as const];
    }),
  );
}

/** Les pièces d'un set dans l'ordre de ses tuiles (`SetCard`, `shownPieceIdx`). */
const SET_PIECES = ['helmet', 'armor', 'gloves', 'shoes'] as const;

/**
 * Ce que la tuile d'un set montre, par id : l'icône d'enchantement, ses quatre
 * pièces 6★, et ses bonus au dernier palier connu, en anglais (repli sur le
 * premier, comme la page /equipment). `has2P` : le set a un bonus 2 pièces —
 * Revenge et Patience n'en ont pas, ils ne s'apparient pas dans un combo 2 + 2.
 */
function setTileFacts() {
  return new Map(
    getSetViews('en').map((s) => {
      const last = s.tiers.at(-1);
      const p2 = last?.p2 ?? s.tiers[0]?.p2;
      const p4 = last?.p4 ?? s.tiers[0]?.p4;
      return [
        s.id,
        {
          setIcon: s.icon,
          pieceIcons: SET_PIECES.map((slot) => s.pieceIcons[slot] ?? ''),
          p2,
          p4,
          has2P: Boolean(p2),
        },
      ] as const;
    }),
  );
}

/**
 * Le sous-onglet « Gear reco » de la fiche : les presets en lecture seule, les
 * listes des sélecteurs (celles de l'admin, jointes à ce que leurs tuiles
 * montrent — `gearTileFacts`, `setTileFacts`) et, avec `id`, les builds de ce
 * perso lus du disque à l'instant. Pas de roster : la fiche fournit le perso.
 *
 * Les builds viennent DEUX fois : `builds` en pièces (presets dépliés, comme
 * l'admin les édite) et `disk` tels que le fichier les porte. La page a besoin
 * des deux — un slot resté sur son preset repart sous son `$slug` d'origine, et
 * ne redevient des pièces que si on le règle à la pièce (deux presets peuvent
 * avoir le même contenu : replier des pièces rendrait le premier des deux, pas
 * forcément celui que le build citait).
 *
 * `statIcons` : la table `STAT_ICON` du site (abréviation → sprite), pour les
 * puces de stat principale de l'aperçu.
 */
export function gearRecoState(id?: string) {
  const reco = loadGearReco();
  const presets = loadGearPresets();
  const options = gearSelectOptions();
  const slim = (list: GearOption[]) =>
    list.map((o) => ({
      id: o.id,
      label: o.label,
      icon: o.icon,
      classLimits: o.classLimits,
      mainStats: o.mainStats,
    }));
  // Une option sans famille (ou sans vue de set) reste telle quelle : la page
  // lui pose une tuile sans cadre de rareté connu.
  const pieces = (list: GearOption[], families: GearFamily[]) => {
    const facts = gearTileFacts(families);
    return slim(list).map((o) => ({ ...o, ...facts.get(o.id) }));
  };
  const sets = setTileFacts();
  const disk = id === undefined ? undefined : (reco[id] ?? []);
  return {
    presets: { talismans: presets.talismans, sets: presets.sets, substats: presets.substats },
    options: {
      weapons: pieces(options.weapons, getWeaponFamilies()),
      amulets: pieces(options.amulets, getAmuletFamilies()),
      talismans: pieces(options.talismans, getTalismanFamilies()),
      sets: slim(options.sets).map((o) => ({
        ...o,
        ...sets.get(o.id),
        short: RECO_WORDS.set(o.id),
      })),
    },
    langs: {
      default: DEFAULT_LANG,
      main: NOTE_LANGS,
      extra: LANGS.filter((l) => !NOTE_LANGS.includes(l)),
    },
    // Les mots du nom calculé (`ui/build-name.mjs`), en anglais.
    names: {
      tags: BUILD_TAGS.map((id) => ({ id, label: RECO_WORDS.tag(id) })),
      mix: RECO_WORDS.mix('{set}'),
    },
    statIcons: STAT_ICON,
    // Les pièces Chaos : les jetons du Réacteur, et les effets de Module (la
    // page ne montre que ceux de la classe du perso).
    chaos: {
      reactor: REACTOR_LINES.map((l) => l.key),
      // Le sprite de chaque ligne, pour l'aperçu (les jetons ELEM ne sont pas
      // dans `STAT_ICON`, R-060).
      reactorIcons: Object.fromEntries(REACTOR_LINES.map((l) => [l.key, l.icon])),
      modules: moduleEffectOptions(),
    },
    ...(disk ? { id, disk, builds: disk.map((b) => expandBuild(b, presets)) } : {}),
  };
}

/** Le nom anglais d'un build brut, celui de `/api/reco`. */
export function gearBuildName(b: GearBuild, presets: GearPresets): string {
  const combos = (b.sets ?? []).map(
    (c) => c.pieces ?? (c.preset ? (presets.sets[c.preset] ?? []) : []),
  );
  return buildName(combos, b.tags ?? [], RECO_WORDS);
}

const NO_NAME = 'sans nom : pas de set commun, ajouter une mention';

export const tagsOf = (text: string): string[] => (text.match(TAG_REGEX) ?? []).sort();

/** Les jetons de `GearBuild.reactor`. */
const REACTOR_KEYS: ReadonlySet<string> = new Set(REACTOR_LINES.map((l) => l.key));

/**
 * Ce que `validateGearBuilds` ne voit pas — il ne contrôle que la FORME, et un
 * id vide ou un preset qui n'existe pas sont des chaînes comme les autres. Or
 * l'enregistrement committe sur `main`, que « Pousser » envoie : trois contrôles
 * avant d'écrire.
 *
 *   - les RÉFÉRENCES : chaque pièce est un id des sélecteurs, chaque `$slug` un
 *     preset du fichier, un build a un nom ;
 *   - les TAGS INLINE des textes, par `checkText` — la résolution de
 *     `tag-control.ts`, dont le test fait échouer la suite sur un tag sans
 *     correspondance ;
 *   - la PARITÉ des balises d'une note écrite dans toutes les langues du site,
 *     règle de `inline-tag-parity.test.ts` (même forme de balise, même
 *     condition : il ne regarde que les blocs complets).
 *
 * Une stat principale hors du pool de sa pièce n'est PAS refusée : le fichier
 * en porte, et les refuser bloquerait l'enregistrement de ces persos.
 */
export function checkGearBuilds(
  builds: GearBuild[],
  catalog: GearCatalog,
  charClass?: string,
): GearIssue[] {
  const issues: GearIssue[] = [];
  const { presets } = catalog;
  const names = builds.map((b) => gearBuildName(b, presets));

  builds.forEach((b, build) => {
    const add = (slot: GearSlot, message: string, index?: number): void =>
      void issues.push({ build, slot, ...(index === undefined ? {} : { index }), message });
    const tags = (slot: GearSlot, text: string, where = ''): void => {
      for (const c of checkText(text)) if (!c.ok) add(slot, `${where}${c.tag} — ${c.reason}`);
    };

    // Le nom vient des sets et des mentions ; il est la clé du build dans
    // `/api/reco`, donc unique chez un perso.
    const name = names[build];
    if (!name) add('tags', NO_NAME);
    else if (names.indexOf(name) < build)
      add('tags', `même nom que le build ${names.indexOf(name) + 1} : ajouter une mention`);

    for (const slot of ['weapons', 'amulets'] as const)
      (b[slot] ?? []).forEach((p, i) => {
        if (!catalog[slot].has(p.id))
          add(slot, p.id ? `pièce inconnue « ${p.id} »` : 'pièce non choisie', i);
      });

    (b.talismans ?? []).forEach((t, i) => {
      if (t.startsWith('$')) {
        if (!Object.hasOwn(presets.talismans, t.slice(1)))
          add('talismans', `preset inconnu « ${t} »`, i);
      } else if (!catalog.talismans.has(t))
        add('talismans', t ? `talisman inconnu « ${t} »` : 'talisman non choisi', i);
    });

    (b.sets ?? []).forEach((combo, i) => {
      if (combo.preset) {
        if (!Object.hasOwn(presets.sets, combo.preset))
          add('sets', `preset inconnu « $${combo.preset} »`, i);
        return;
      }
      if (!combo.pieces?.length) return add('sets', 'combo vide', i);
      for (const p of combo.pieces)
        if (!catalog.sets.has(p.set))
          add('sets', p.set ? `set inconnu « ${p.set} »` : 'set non choisi', i);
    });

    if (b.substats) {
      if (b.substats.startsWith('$') && !Object.hasOwn(presets.substats, b.substats.slice(1)))
        add('substats', `preset inconnu « ${b.substats} »`);
      tags('substats', b.substats);
    }

    if (b.reactor !== undefined) {
      if (b.reactor.startsWith('$')) add('reactor', 'pas de preset de Réacteur');
      else {
        const seen = new Set<string>();
        for (const token of normalizeReactor(b.reactor).split(/[>=]/)) {
          if (!token) add('reactor', 'jeton vide (un « > » ou « = » de trop)');
          else if (!REACTOR_KEYS.has(token))
            add('reactor', `ligne inconnue « ${token} » (${[...REACTOR_KEYS].join(', ')})`);
          else if (seen.has(token)) add('reactor', `« ${token} » cité deux fois`);
          seen.add(token);
        }
      }
    }

    const effects = new Set<string>();
    (b.module ?? []).forEach((e, i) => {
      const cls = catalog.moduleEffects.get(e);
      if (!cls) add('module', e ? `effet inconnu « ${e} »` : 'effet non choisi', i);
      else if (charClass && cls !== charClass)
        add('module', `« ${e} » est un effet de module ${cls}, le perso est ${charClass}`, i);
      else if (effects.has(e)) add('module', `« ${e} » cité deux fois`, i);
      effects.add(e);
    });

    const note: Partial<Record<string, string>> = b.note ?? {};
    for (const [lang, text] of Object.entries(note)) if (text) tags('note', text, `${lang} : `);
    if (Object.keys(note).length && !note[DEFAULT_LANG]?.trim())
      add('note', `pas de texte « ${DEFAULT_LANG} », la langue de repli`);
    if (LANGS.every((l) => typeof note[l] === 'string')) {
      const ref = tagsOf(note[DEFAULT_LANG] ?? '').join(' ');
      for (const lang of LANGS) {
        const own = tagsOf(note[lang] ?? '').join(' ');
        if (own !== ref)
          add(
            'note',
            `${lang} : balises « ${own || 'aucune'} », « ${DEFAULT_LANG} » porte « ${ref || 'aucune'} »`,
          );
      }
    }
  });
  return issues;
}

/** Situe un écart de `validateGearBuilds` (« gearReco[id][1].weapons[0].id — … »). */
function locateGearError(error: string): GearIssue {
  const m = error.match(/^gearReco\[[^\]]*\]\[(\d+)\](?:\.(\w+))?(?:\[(\d+)\])?\S* — (.*)$/);
  if (!m) return { build: null, message: error };
  const [, build, slot, index, message] = m;
  const known = slot !== undefined && slot in GEAR_SLOT_LABELS;
  return {
    build: Number(build),
    ...(known ? { slot: slot as GearSlot } : {}),
    ...(known && index !== undefined ? { index: Number(index) } : {}),
    message: known ? message : error,
  };
}

/** La lecture et les deux écritures de `saveGearReco`, injectées : le store et git. */
export interface GearRecoDeps {
  load: () => Record<string, GearBuild[]>;
  upsert: (id: string, builds: GearBuild[]) => Promise<string[]>;
  commitPaths: (paths: string[], message: string, report?: Report) => Outcome;
}

/** Celles de la route : le store de l'admin et le vrai `commitPaths`. */
export const GEAR_RECO_DEPS: GearRecoDeps = {
  load: loadGearReco,
  upsert: upsertGearReco,
  commitPaths,
};

/**
 * Enregistre les builds d'un perso — la liste COMPLÈTE, comme la route de
 * l'admin (une liste vide retire la clé) : forme, références et tags contrôlés
 * (`checkGearBuilds`), écriture par `upsertGearReco` (qui replie les pièces
 * vers leurs presets et trie le fichier), puis un commit sur ce seul fichier.
 * Une liste vide ne demande rien avant (un commit local se défait) : le journal
 * dit que le perso est retiré du fichier.
 *
 * Une erreur n'écrit ni ne committe RIEN : `issues` les situe pour la page, le
 * journal les dit. `written` distingue l'échec d'après écriture (un commit
 * refusé) — le disque porte alors les builds, et la page le relit.
 *
 * La liste remplace celle du disque : `was` est celle que la page avait chargée, et un
 * disque qui ne la porte plus refuse tout (`stale`), sauf s'il porte déjà `builds`.
 */
export async function saveGearReco(
  id: string,
  builds: GearBuild[],
  deps: GearRecoDeps,
  report?: Report,
  was?: GearBuild[],
): Promise<Outcome & { issues: GearIssue[]; written: boolean; stale?: boolean }> {
  const char = getCharacterListItems().find((c) => c.id === id);
  if (!char) return { ok: false, log: [`Perso inconnu : ${id}`], issues: [], written: false };
  const name = characterDisplayName(char);

  // Les noms ne se calculent que sur une forme juste.
  let labels: string[] = [];
  const refuse = (issues: GearIssue[]) => ({
    ok: false,
    log: issues.map((i) => {
      const label = i.build === null ? '' : labels[i.build];
      const where = [
        i.build === null ? name : `build ${i.build + 1}${label ? ` « ${label} »` : ''}`,
        ...(i.slot
          ? [`${GEAR_SLOT_LABELS[i.slot]}${i.index === undefined ? '' : ` ${i.index + 1}`}`]
          : []),
      ].join(' · ');
      return `REFUSÉ — ${where} : ${i.message}`;
    }),
    issues,
    written: false,
  });

  const now = deps.load()[id] ?? [];
  if (was && !sameJson(now, was) && !sameJson(now, builds))
    return {
      ok: false,
      log: [`REFUSÉ — builds de ${name} : le disque a changé depuis le chargement.`],
      issues: [],
      written: false,
      stale: true,
    };

  // La FORME d'abord : le contrôle des références parcourt les builds.
  const shape = validateGearBuilds(id, builds);
  if (shape.length) return refuse(shape.map(locateGearError));
  const catalog = gearCatalog();
  labels = builds.map((b) => gearBuildName(b, catalog.presets));
  const issues = checkGearBuilds(builds, catalog, char.class);
  if (issues.length) return refuse(issues);

  const j = journal(report);
  const errors = await deps.upsert(id, builds);
  if (errors.length) return refuse(errors.map(locateGearError));
  j.done(
    builds.length
      ? `${name} : ${builds.length} build${builds.length > 1 ? 's' : ''} écrit${builds.length > 1 ? 's' : ''}.`
      : `gear-reco : ${name} retiré du fichier.`,
  );

  const commit = deps.commitPaths([GEAR_RECO_PATH], `chore(gear-reco): ${name}`, report);
  return { ok: commit.ok, log: [...j.lines, ...commit.log], issues: [], written: true };
}

/** Ce que rend l'aperçu de l'admin : les builds résolus, les libellés de la fiche. */
type GearPreview = Awaited<ReturnType<typeof previewGearReco>>;

/**
 * L'aperçu du sous-onglet Gear reco de la fiche : les builds EN COURS d'édition, tels que
 * `gToBuild` les enverrait à l'enregistrement, résolus par `previewGearReco` —
 * l'aperçu de l'admin, donc le résolveur de la fiche perso, appelé tel quel
 * (`'use server'` n'est ici qu'une chaîne ; sa garde `IS_DEV` passe grâce à
 * `env.ts`). Rien ne s'écrit.
 *
 * Tolérant, comme le résolveur : un id inconnu ou un preset absent sortent en
 * pièces `unresolved`, un nom vide passe — c'est un aperçu, pas un contrôle.
 * Seule la FORME est exigée (`validateGearBuilds` : une liste de builds, un nom
 * en chaîne, des listes de pièces), parce que le résolveur lève ou divague sur
 * autre chose. Tout refus est RENDU, jamais levé — une forme fausse, une
 * résolution qui lève, et l'aperçu que sa garde `IS_DEV` aurait coupé (il
 * rendrait zéro build sans rien dire).
 */
export async function previewGearBuilds(
  builds: unknown,
  lang: unknown,
): Promise<GearPreview | { error: string }> {
  if (!Array.isArray(builds)) return { error: 'builds : une liste de builds attendue' };
  const list = builds as GearBuild[];
  const shape = validateGearBuilds('aperçu', list).map(locateGearError);
  if (shape.length)
    return {
      error: shape
        .map((i) =>
          i.build === null
            ? i.message
            : `build ${i.build + 1}${i.slot ? ` · ${GEAR_SLOT_LABELS[i.slot]}` : ''} : ${i.message}`,
        )
        .join(' ; '),
    };
  try {
    const out = await previewGearReco(list, typeof lang === 'string' ? lang : DEFAULT_LANG);
    if (list.length && !out.builds.length)
      return { error: 'L’aperçu n’a rien rendu : sa garde IS_DEV l’a coupé (NODE_ENV).' };
    return out;
  } catch (e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

/** Ce que rend le traducteur de l'admin : une traduction par texte, et le moteur. */
type Translated = Awaited<ReturnType<typeof autoTranslate>>;

/**
 * Ce dont `translateNotes` dépend, injecté : le traducteur, et la présence
 * d'une clé. Aucun test n'appelle DeepL ni Anthropic.
 */
export interface TranslateDeps {
  autoTranslate: (texts: string[], targets: Lang[]) => Promise<Translated>;
  /** Une clé de traduction est-elle posée ? La clé elle-même ne sort pas d'ici. */
  hasKey: () => boolean;
}

/**
 * Celles de la route : `autoTranslate` de l'admin (DeepL, puis Claude Haiku
 * quand son quota est vide) et les variables qu'il lit — à l'appel, `.env.local`
 * étant chargé après les imports.
 */
export const TRANSLATE_DEPS: TranslateDeps = {
  autoTranslate,
  hasKey: () =>
    [process.env.DEEPL_API_KEY ?? process.env.DEEPL_API, process.env.ANTHROPIC_API_KEY].some(
      (key) => key?.trim(),
    ),
};

export const NO_TRANSLATE_KEY = 'Pas de clé DEEPL_API_KEY ni ANTHROPIC_API_KEY dans .env.local';

/**
 * « Traduire » : des textes anglais vers les autres langues du site, d'UN appel
 * (`autoTranslate` prend tous les textes à la fois et préserve les tags `{…}`).
 * `results` est aligné sur `texts` ; un texte vide n'est pas envoyé et rend
 * `{}`. Générique — `POST /api/translate` : les notes d'un perso (Gear reco, né
 * pour lui, d'où le nom), le titre et les puces d'une entrée du journal du site,
 * UNE PUCE = UN TEXTE (cf. `changelog-text.ts`).
 *
 * Rien ne s'écrit ici : la page pose les traductions dans son modèle, et c'est
 * l'enregistrement de l'onglet qui les contrôle (`saveGearReco` : les tags).
 *
 * Tout échec est RENDU, jamais levé — pas de clé (sans appeler le moteur), un
 * refus de DeepL ou d'Anthropic, et le moteur qui ne traduit rien : `provider`
 * à `none` est ce que rend `autoTranslate` quand sa garde `IS_DEV` le coupe
 * (cf. `env.ts`), un silence qui laisserait croire le texte traduit.
 */
export async function translateNotes(
  texts: string[],
  deps: TranslateDeps,
): Promise<Translated | { error: string }> {
  if (!deps.hasKey()) return { error: NO_TRANSLATE_KEY };
  const results: Translated['results'] = texts.map(() => ({}));
  const sent = texts.flatMap((text, i) => (text.trim() ? [i] : []));
  if (!sent.length) return { results, provider: 'none' };
  try {
    const out = await deps.autoTranslate(
      sent.map((i) => texts[i]),
      LANGS.filter((l) => l !== DEFAULT_LANG),
    );
    if (out.provider === 'none')
      return { error: 'Le traducteur n’a rien rendu : sa garde IS_DEV l’a coupé (NODE_ENV).' };
    sent.forEach((i, k) => {
      results[i] = out.results[k] ?? {};
    });
    // Le journal du glossaire des noms propres (créé, appliqué, ou pourquoi pas).
    return { results, provider: out.provider, ...(out.glossary ? { glossary: out.glossary } : {}) };
  } catch (e: unknown) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
