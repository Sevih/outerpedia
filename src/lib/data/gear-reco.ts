/**
 * Lecture des RECOMMANDATIONS D'ÉQUIPEMENT curées (`data/curated/gear-reco.json`
 * + `gear-presets.json`) : presets `$slug` résolus, équipements matérialisés
 * (nom localisé, icône, grade) depuis le généré. Lu au FS pour que l'admin voie
 * ses écritures immédiatement.
 */
import { loadCuratedJson } from '@/lib/data/disk';
import type { GearBuild, GearPresets, LangDict, Option, SetComboPiece } from '@contracts';
import type { Lang } from '@/lib/i18n/config';
import type { TFunction } from '@/i18n';
import { lRec } from '@/lib/i18n/localize';
import { normalizeReactor, statOptionView } from '@/lib/stats';
import { PIECE_ORDER } from '@/lib/data/gear-order';
import { getEnhanceRules } from '@/lib/data/equipment-enhance';
import { getBreakLimits } from '@/lib/data/equipment-break-limits';
import { mainOptionAt } from '@/lib/damage/item';
import {
  equipmentEditorialStamp,
  getAmuletFamilies,
  getSetViews,
  getTalismanFamilies,
  getWeaponFamilies,
  resolvePassives,
  setEffectText,
  slugifyEquipment,
  topMainSlots,
  withClassSuffix,
  type GearFamily,
  type ResolvedSource,
} from '@/lib/data/equipment';
import { getChaosModules, getChaosReactors, moduleEffects } from '@/lib/data/equipment-chaos';
import { buildNameWords } from '@/lib/data/gear-build-words';
import { buildName } from '@/lib/gear-build-name';
import { img } from '@/lib/images';
import weaponsData from '@data/generated/equipment/weapon.json';
import accessoryData from '@data/generated/equipment/accessory.json';
import talismanData from '@data/generated/equipment/talisman.json';
import setsData from '@data/generated/equipment/sets.json';
import poolsData from '@data/generated/equipment/pools.json';

interface EquipEntry {
  name: LangDict;
  icon?: string;
  grade?: string;
  classLimit?: string | null;
  star?: number;
  main?: string[];
}
interface SetEntry {
  name: LangDict;
  icon?: string;
  tiers?: { '2p'?: { stat: string; value: string }; '4p'?: { stat: string; value: string } }[];
}

const WEAPONS = weaponsData as unknown as Record<string, EquipEntry>;
const AMULETS = accessoryData as unknown as Record<string, EquipEntry>;
const TALISMANS = talismanData as unknown as Record<string, EquipEntry>;
const SETS = setsData as unknown as Record<string, SetEntry>;
const POOLS = poolsData as unknown as Record<string, Option[]>;
const ENHANCE = getEnhanceRules();
// Dernier palier de percée (4) : nombre de facteurs de `breakLimits.json`.
const MAX_TIER = Math.max(0, ...Object.values(getBreakLimits()).map((b) => b.factors.length));

/** Tous les builds curés (clé = id de perso), bruts. */
export function loadGearReco(): Record<string, GearBuild[]> {
  return loadCuratedJson<Record<string, GearBuild[]>>('curated/gear-reco.json', {});
}

/** Presets partagés, bruts (`_doc` du fichier ignoré par les consommateurs). */
export function loadGearPresets(): GearPresets {
  return loadCuratedJson<GearPresets>('curated/gear-presets.json', {
    talismans: {},
    sets: {},
    substats: {},
  });
}

/** Source d'obtention localisée (tooltip des MiniCards). */
export interface ResolvedItemSource {
  bosses: { id: string; name: string; icon: string; sourceLabel?: string }[];
  /** Slugs de boutique extraits — traduits par la page. */
  shops?: string[];
  label?: string;
}

/** Équipement matérialisé pour l'affichage (MiniCard + tooltip). */
export interface ResolvedGearItem {
  id: string;
  name: string;
  icon?: string;
  grade?: string;
  /** Étoiles du haut de famille (tuile 6★, comme /equipment). */
  star?: number;
  mainStat?: string;
  /** Lien vers la page détail (slug de famille). */
  slug?: string;
  /** URL complète de la tuile (pièces Chaos : `images/items/`) — remplace `icon`. */
  iconSrc?: string;
  /** Icône d'effet posée sur la tuile (passif). */
  overlayIcon?: string;
  /** Classe unique restreinte (icône sur la tuile). */
  classType?: string;
  /** Valeur max (+10 T4) par clé de main stat curée. */
  mainStatMax?: Record<string, string>;
  /** Passif : nom + icône + textes au PALIER MAX (T4 / Lv10). */
  effectName?: string;
  effectIcon?: string;
  effectTexts?: string[];
  source?: ResolvedItemSource;
  /** Référence `!name` non résolue à l'import (à arbitrer dans l'admin). */
  unresolved?: boolean;
}

export interface ResolvedSetPiece {
  id: string;
  name: string;
  slug?: string;
  /** Icône d'enchantement du set (overlay des tuiles). */
  icon?: string;
  /** Tuiles des 4 pièces 6★ (helmet/armor/gloves/shoes, ordre fixe). */
  pieceIcons?: string[];
  count: number;
}

/** Un set distinct du build, avec ses bonus 2p/4p (4p seulement si joué à 4). */
export interface ResolvedSetEffect {
  id: string;
  name: string;
  slug?: string;
  icon?: string;
  maxCount: number;
  effect2?: string;
  effect4?: string;
  source?: ResolvedItemSource;
}

/**
 * Réacteur Chaos d'un build : la tuile du Réacteur Legendary (celui qu'on
 * farme et dont on vise les lignes) et la priorité de ses lignes, telle que
 * curée (« ELEM DMG UP%>ATK%=CHD », jetons de `REACTOR_LINES`).
 */
export interface ResolvedReactorReco {
  item: ResolvedGearItem;
  prio: string;
}

/** Un effet de Module visé, au rang le plus fort (texte du jeu). */
export interface ResolvedModuleEffect {
  effect: string;
  icon?: string;
  desc: string;
  /** Id d'effet inconnu des tables (à corriger dans l'admin). */
  unresolved?: boolean;
}

/**
 * Module Chaos d'un build : la tuile du Module Legendary de la classe (celui
 * qui porte les effets visés) et les effets, liste OU ordonnée.
 */
export interface ResolvedModuleReco {
  item?: ResolvedGearItem;
  effects: ResolvedModuleEffect[];
}

export interface ResolvedBuild {
  /** Nom calculé depuis les sets et les mentions (`buildName`). */
  name: string;
  weapons: ResolvedGearItem[];
  amulets: ResolvedGearItem[];
  talismans: ResolvedGearItem[];
  sets: ResolvedSetPiece[][];
  setEffects: ResolvedSetEffect[];
  /** Priorité de substats résolue (« ATK>CHC=CHD>SPD »). */
  substats?: string;
  reactor?: ResolvedReactorReco;
  module?: ResolvedModuleReco;
  note?: string;
}

// Index id de membre → famille, par slot (les familles portent slug/passifs/
// source, DÉRIVÉS de l'éditorial curé → mutables : cache STAMPÉ sur le mtime du
// curé, sinon il se périmerait dans le process admin, à rebours de l'en-tête.
type Slot = 'weapons' | 'amulets' | 'talismans';
let famByMember: { stamp: number; index: Record<Slot, Map<string, GearFamily>> } | null = null;
function familyOf(slot: Slot, id: string): GearFamily | undefined {
  const stamp = equipmentEditorialStamp();
  if (!famByMember || famByMember.stamp !== stamp) {
    const index = (fams: GearFamily[]) => {
      const m = new Map<string, GearFamily>();
      for (const f of fams) for (const mid of f.ids) m.set(mid, f);
      return m;
    };
    famByMember = {
      stamp,
      index: {
        weapons: index(getWeaponFamilies()),
        amulets: index(getAmuletFamilies()),
        talismans: index(getTalismanFamilies()),
      },
    };
  }
  return famByMember.index[slot].get(id);
}

/**
 * Mains possibles d'un objet de reco ou de butin : celles de sa famille au
 * palier max (`topMainSlots`), dans LA variante de classe quand la famille en
 * décline (Briareos/Gorgon : chaque classe a son pool) ; hors famille, celles
 * de la ligne elle-même.
 */
function mainOptionsOf(
  table: Record<string, EquipEntry>,
  f: GearFamily | undefined,
  e: EquipEntry,
  byClass: boolean,
): Option[] {
  if (!f) return (e.main ?? []).flatMap((g) => POOLS[g] ?? []);
  const ids = byClass ? f.ids.filter((id) => table[id]?.classLimit === e.classLimit) : f.ids;
  return topMainSlots(ids, table).flat();
}

/**
 * Valeurs max (+10 au dernier palier de percée, float32 tronqué du client) des
 * main stats curées d'un item — clé de chip → valeur affichée (« 60% » / « 1200 »).
 */
function mainStatMaxOf(options: Option[], mainStat?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!mainStat) return out;
  const wanted = new Set(mainStat.split('/').map((s) => s.trim().toUpperCase()));
  for (const o of options) {
    if (!o.stat || o.stat === 'none' || o.buff) continue;
    const { key, percent } = statOptionView(o.stat, o.mode);
    if (!wanted.has(key.toUpperCase()) || out[key]) continue;
    const raw = o.levels?.length
      ? o.levels[o.levels.length - 1]
      : mainOptionAt(o.value, ENHANCE, ENHANCE.maxEnhance, MAX_TIER);
    out[key] = percent ? `${raw / 10}%` : String(raw);
  }
  return out;
}

/** Textes du passif à l'état MAX (T4 gear / Lv10 talisman) : add cumule, replace écrase. */
function effectAtMaxOf(
  passives: GearFamily['passives'],
  lang: Lang,
): { name?: string; icon?: string; texts: string[] } {
  const refs = resolvePassives(passives, lang);
  if (!refs.length) return { texts: [] };
  let texts: string[] = [];
  for (const r of refs) {
    const text = r.last ?? r.first;
    if (r.isAdd) texts.push(text);
    else texts = [text];
  }
  return { name: refs[0].name, icon: refs[0].icon, texts };
}

function effectAtMax(f: GearFamily, lang: Lang): { name?: string; icon?: string; texts: string[] } {
  return effectAtMaxOf(f.passives, lang);
}

function toItemSource(s: ResolvedSource | undefined, lang: Lang): ResolvedItemSource | undefined {
  if (!s) return undefined;
  return {
    bosses: s.bosses.map((b) => ({
      id: b.id,
      name: lRec(b.name, lang) || b.name.en,
      icon: b.icon,
      ...(b.source ? { sourceLabel: lRec(b.source, lang) || b.source.en } : {}),
    })),
    shops: s.shops.length ? s.shops : undefined,
    label: s.label,
  };
}

/**
 * Executioner's Charm s'affiche « +10 » DANS LES RECOS D'ÉQUIPEMENT, et nulle
 * part ailleurs (décision Sevih, 03/08) : la reco vise ce palier précis.
 *
 * ⚠ NE PAS GÉNÉRALISER. Cinq autres talismans gagnent eux aussi un passif à +10
 * (Gladiator's, Rogue's, Sage's, Prophet's, Saint's Charm) et ne doivent PAS
 * porter la mention : c'est un choix éditorial, pas une propriété de la donnée.
 * Posé ici et pas dans `ItemRow`, qui sert aussi au butin de donjon.
 *
 * Comparé au SLUG et non au nom : le nom est déjà localisé au moment du rendu,
 * un test sur l'anglais ne matcherait que sur la version EN du site.
 */
const RECO_PLUS_10_SLUG = 'executioners-charm';

function resolveItem(
  slot: Slot,
  table: Record<string, EquipEntry>,
  id: string,
  lang: Lang,
  mainStat?: string,
): ResolvedGearItem {
  if (id.startsWith('!')) return { id, name: id.slice(1), mainStat, unresolved: true };
  const e = table[id];
  if (!e) return { id, name: id, mainStat, unresolved: true };
  const f = familyOf(slot, id);
  // Variante de classe (Briareos/Gorgon : 5 objets distincts sous un même
  // nom) : la tuile, le passif et le nom suffixé sont ceux de LA variante
  // référencée par le build — la tête de famille (Striker) ne la représente pas.
  const variant =
    f && e.classLimit ? f.classPassives?.find((v) => v.classLimit === e.classLimit) : undefined;
  const eff = variant
    ? effectAtMaxOf(variant.passives, lang)
    : f
      ? effectAtMax(f, lang)
      : { texts: [] };
  const maxes =
    slot === 'talismans' ? {} : mainStatMaxOf(mainOptionsOf(table, f, e, !!variant), mainStat);
  const slug = variant ? variant.slug : f?.slug;
  const name = lRec(variant ? withClassSuffix(e.name, variant.classLimit) : e.name, lang);
  return {
    id,
    name: slot === 'talismans' && slug === RECO_PLUS_10_SLUG ? `${name} +10` : name,
    // Tuile du HAUT de famille (6★) — les paliers bas ont d'autres miniatures —
    // SAUF variante de classe : sa propre tuile.
    icon: variant ? e.icon : (f?.icon ?? e.icon),
    grade: f?.grade ?? e.grade,
    star: f?.stars.at(-1),
    mainStat,
    slug,
    overlayIcon: eff.icon || undefined,
    classType: variant
      ? variant.classLimit
      : f && f.classLimits.length === 1
        ? f.classLimits[0]
        : undefined,
    ...(Object.keys(maxes).length ? { mainStatMax: maxes } : {}),
    ...(eff.name ? { effectName: eff.name, effectIcon: eff.icon } : {}),
    ...(eff.texts.length ? { effectTexts: eff.texts } : {}),
    source: toItemSource(f?.source, lang),
  };
}

/**
 * Texte d'un bonus de set au palier demandé : `'base'` = premier palier (celui
 * qu'on farme), `'enchanted'` = dernier (percée 4). Nom OFFICIEL de la stat
 * (« Attack +35% ») ou description officielle pour les bonus riches
 * (Immunity, Revenge…) — même rendu que la page /equipment.
 */
function setBonus(
  entry: SetEntry,
  piece: '2p' | '4p',
  tier: 'base' | 'enchanted',
  lang: Lang,
): string | undefined {
  const tiers = entry.tiers ?? [];
  const row = tier === 'base' ? tiers[0] : tiers[tiers.length - 1];
  return setEffectText(row?.[piece] ?? null, lang);
}

/** Tuile d'une pièce Chaos (images `items/`, sans famille ni passif). */
function chaosTile(
  piece: { id: string; slug: string; name: LangDict; icon: string; grade: string },
  lang: Lang,
  classType?: string,
): ResolvedGearItem {
  return {
    id: piece.id,
    name: lRec(piece.name, lang) || piece.name.en,
    icon: piece.icon,
    iconSrc: img.item(piece.icon),
    grade: piece.grade,
    slug: piece.slug,
    ...(classType ? { classType } : {}),
  };
}

/** Le Réacteur que vise une reco : le Legendary à lignes tirées. */
function resolveReactor(raw: string, lang: Lang): ResolvedReactorReco | undefined {
  // Déjà normalisé à l'écriture (quick) ; relu normalisé, à toutes fins (R-062).
  const prio = normalizeReactor(raw);
  if (!prio) return undefined;
  const r = getChaosReactors().find((x) => x.grade === 'unique' && !x.fixed);
  return {
    item: r ? chaosTile(r, lang) : { id: 'reactor', name: 'Chaos Reactor', unresolved: true },
    prio,
  };
}

/**
 * Effets visés → le Module Legendary (à effets tirés) qui les porte, et chaque
 * effet au rang le plus fort. Le Module est celui de la classe : la saisie
 * (quick) n'offre que ses effets ; il est retrouvé par le premier effet connu.
 */
function resolveModule(effects: string[], lang: Lang): ResolvedModuleReco | undefined {
  if (!effects.length) return undefined;
  const legendary = getChaosModules().filter((m) => m.grade === 'unique' && !m.fixed);
  const holder = effects
    .map((e) => legendary.find((m) => m.options.some((o) => o.effect === e)))
    .find(Boolean);
  // Rang 1 d'abord (`moduleEffects`) : le texte du jeu au rang le plus fort.
  const strongest = new Map(
    (holder ? moduleEffects(holder.options) : []).map((levels) => [levels[0].effect, levels[0]]),
  );
  return {
    item: holder ? chaosTile(holder, lang, holder.class) : undefined,
    effects: effects.map((e) => {
      const o = strongest.get(e);
      return o
        ? { effect: e, icon: o.icon, desc: lRec(o.desc, lang) || o.desc.en }
        : { effect: e, desc: e, unresolved: true };
    }),
  };
}

/** Builds d'un perso, presets résolus et équipements matérialisés. */
export function getCharacterGearReco(
  charId: string,
  lang: Lang,
  t: TFunction,
): ResolvedBuild[] | null {
  const builds = loadGearReco()[charId];
  if (!builds?.length) return null;
  return resolveGearBuilds(builds, loadGearPresets(), lang, t);
}

/**
 * Matérialise une liste de builds BRUTS (presets `$` résolus, équipements +
 * sets + passifs) — même sortie que la fiche perso. Séparé de la lecture disque
 * pour que l'aperçu admin puisse résoudre l'état EN COURS d'édition.
 */
export function resolveGearBuilds(
  builds: GearBuild[],
  presets: GearPresets,
  lang: Lang,
  t: TFunction,
): ResolvedBuild[] {
  const words = buildNameWords(lang, t);
  const setViews = new Map(getSetViews(lang).map((v) => [v.id, v]));

  return builds.map((b): ResolvedBuild => {
    const taliIds = (b.talismans ?? []).flatMap((tn) =>
      tn.startsWith('$') ? (presets.talismans[tn.slice(1)] ?? [tn]) : [tn],
    );
    const combos: SetComboPiece[][] = (b.sets ?? []).map(
      (c) => c.pieces ?? (c.preset ? (presets.sets[c.preset] ?? []) : []),
    );
    const substats = b.substats?.startsWith('$')
      ? presets.substats[b.substats.slice(1)]
      : b.substats;

    // Sets distincts du build (bonus 4p seulement si un combo le joue à 4),
    // au palier ENCHANTÉ, celui d'un build fini, et marqués comme tels
    // (décision de Sevih du 15/10/2026 ; le butin, lui, montre la base).
    const legend = new Map<string, ResolvedSetEffect>();
    for (const combo of combos)
      for (const p of combo) {
        const entry = SETS[p.set];
        if (!entry) continue;
        const prev = legend.get(p.set);
        if (prev) prev.maxCount = Math.max(prev.maxCount, p.count);
        else
          legend.set(p.set, {
            id: p.set,
            name: lRec(entry.name, lang),
            slug: slugifyEquipment(entry.name.en),
            icon: entry.icon,
            maxCount: p.count,
            effect2: setBonus(entry, '2p', 'enchanted', lang),
            effect4: setBonus(entry, '4p', 'enchanted', lang),
            source: toItemSource(setViews.get(p.set)?.source, lang),
          });
      }

    return {
      name: buildName(combos, b.tags ?? [], words),
      weapons: (b.weapons ?? []).map((w) =>
        resolveItem('weapons', WEAPONS, w.id, lang, w.mainStat),
      ),
      amulets: (b.amulets ?? []).map((a) =>
        resolveItem('amulets', AMULETS, a.id, lang, a.mainStat),
      ),
      talismans: taliIds.map((id) => resolveItem('talismans', TALISMANS, id, lang)),
      sets: combos.map((combo) =>
        combo.map((p) => {
          const v = setViews.get(p.set);
          return {
            id: p.set,
            name: lRec(SETS[p.set]?.name ?? { en: p.set }, lang),
            slug: SETS[p.set] ? slugifyEquipment(SETS[p.set].name.en) : undefined,
            icon: SETS[p.set]?.icon,
            pieceIcons: v
              ? PIECE_ORDER.map((s) => v.pieceIcons[s]).filter((i): i is string => Boolean(i))
              : undefined,
            count: p.count,
          };
        }),
      ),
      setEffects: [...legend.values()],
      substats,
      ...(b.reactor ? { reactor: resolveReactor(b.reactor, lang) } : {}),
      ...(b.module?.length ? { module: resolveModule(b.module, lang) } : {}),
      note: b.note ? lRec(b.note, lang) : undefined,
    };
  });
}

// --- Butin d'un donjon : la même MiniCard, alimentée par les tables du jeu -----
//
// Les guides de boss montrent le pool d'un donjon (cf. `lootDetails` dans
// lib/data/rewards). C'est le MÊME objet à l'écran que dans un build recommandé
// — donc la même résolution, pas une deuxième : tuile du jeu, mains possibles et
// leurs valeurs max, passif au palier max, lien détail.

/** Slot d'une pièce, déduit des tables (une pièce n'appartient qu'à une). */
function slotOf(id: string): Slot | undefined {
  if (WEAPONS[id]) return 'weapons';
  if (AMULETS[id]) return 'amulets';
  if (TALISMANS[id]) return 'talismans';
  return undefined;
}

const TABLES: Record<Slot, Record<string, EquipEntry>> = {
  weapons: WEAPONS,
  amulets: AMULETS,
  talismans: TALISMANS,
};

/**
 * Une pièce de BUTIN matérialisée pour la MiniCard — la VARIANTE telle que la
 * table la droppe (sa tuile, sa classe), pas le haut de sa famille : le jeu
 * décline Briareos en cinq armes, une par classe, et c'est bien cinq objets
 * distincts qui tombent. Le reste vient de la famille : mains possibles et
 * valeurs max, lien détail, et le passif de CETTE classe quand les variantes en
 * ont chacune un (`classPassives` — Briareos, Gorgon).
 *
 * `undefined` si l'id n'est pas une pièce d'équipement : l'appelant sait alors
 * que c'est un item de catalogue (coffre, matériau) et le traite comme tel.
 */
export function resolveLootGear(id: string, lang: Lang): ResolvedGearItem | undefined {
  const slot = slotOf(id);
  if (!slot) return undefined;
  const table = TABLES[slot];
  const e = table[id];
  const f = familyOf(slot, id);
  // Variante de classe d'une famille Briareos/Gorgon : passif, nom suffixé et
  // lien vers la fiche de LA variante, comme partout.
  const lootVariant =
    f && e.classLimit ? f.classPassives?.find((cp) => cp.classLimit === e.classLimit) : undefined;
  // Les mains POSSIBLES (pool roulé) : le loot n'en fixe aucune. Celles de LA
  // variante quand la famille décline par classe — chaque classe a son pool
  // (Briareos/Gorgon), pas l'union de famille.
  const mains = lootVariant ? lootVariant.mainStats : (f?.mainStats ?? []);
  const mainStat = mains.length ? mains.join('/') : undefined;
  const eff = effectAtMaxOf(lootVariant?.passives ?? f?.passives ?? [], lang);
  // Les valeurs max se lisent sur le pool du MÊME objet : SA classe pour une
  // variante (le top de famille est d'une autre classe → autre pool).
  const maxes =
    slot === 'talismans' ? {} : mainStatMaxOf(mainOptionsOf(table, f, e, !!lootVariant), mainStat);
  return {
    id,
    name: lRec(lootVariant ? withClassSuffix(e.name, lootVariant.classLimit) : e.name, lang),
    icon: e.icon,
    grade: e.grade,
    star: e.star,
    mainStat,
    slug: lootVariant ? lootVariant.slug : f?.slug,
    overlayIcon: eff.icon || undefined,
    classType: e.classLimit ?? undefined,
    ...(Object.keys(maxes).length ? { mainStatMax: maxes } : {}),
    ...(eff.name ? { effectName: eff.name, effectIcon: eff.icon } : {}),
    ...(eff.texts.length ? { effectTexts: eff.texts } : {}),
  };
}

/**
 * Le SET d'une pièce d'armure du butin (les pools d'Ecology Study droppent des
 * pièces, pas des sets) : ses quatre tuiles et ses bonus 2p/4p au palier de
 * base — celui qu'on obtient en le farmant.
 */
export function resolveLootSet(
  setId: string,
  lang: Lang,
): { piece: ResolvedSetPiece; effect: ResolvedSetEffect } | undefined {
  const entry = SETS[setId];
  const view = getSetViews(lang).find((v) => v.id === setId);
  if (!entry || !view) return undefined;
  return {
    piece: {
      id: setId,
      name: lRec(entry.name, lang),
      slug: view.slug,
      icon: entry.icon,
      pieceIcons: PIECE_ORDER.map((p) => view.pieceIcons[p]).filter((i): i is string => Boolean(i)),
      // Le pool droppe les quatre pièces : le set est montré entier.
      count: 4,
    },
    effect: {
      id: setId,
      name: lRec(entry.name, lang),
      slug: view.slug,
      icon: entry.icon,
      maxCount: 4,
      effect2: setBonus(entry, '2p', 'base', lang),
      effect4: setBonus(entry, '4p', 'base', lang),
    },
  };
}
