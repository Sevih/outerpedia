/**
 * CONTRAT PUBLIC des recommandations d'équipement — `GET /api/reco/:id`.
 *
 * Consommé par l'app desktop Gear Solver (repo séparé) pour sa fonction « Get
 * preset » : elle traduit cette réponse en filtres de solveur. La FORME est un
 * contrat gelé, repris tel quel — ne pas le changer sans prévenir en
 * face, l'app parse chaque champ.
 *
 * Deux traductions séparent notre curé de ce que l'app attend :
 *
 *  1. VOCABULAIRE DE STATS. Le curé écrit les libellés d'affichage du wiki
 *     (« ATK% », « CHD ») ; le solveur ne connaît que ses clés moteur
 *     (`atkPct`, `critDmg`) et rejette tout le reste en « unknown stat ».
 *
 *  2. PALIER D'ÉQUIPEMENT. Le curé référence le membre BAS de famille (id 4,
 *     « Surefire Greatsword » 1★) parce que c'est la famille qui s'affiche sur
 *     le wiki. L'app, elle, résout l'effet unique via l'INVENTAIRE du joueur
 *     (`game.equipment[itemId].setId`), où l'objet possédé est le 6★ (id 754).
 *     On émet donc l'id canonique du palier max — exactement ce qui était
 *     produisait, qui joignait par nom sur une table réduite aux 6★.
 *     Les variantes par classe (Briareos/Gorgon : 5 objets distincts, un passif
 *     chacun) sont déjà au palier max : elles passent telles quelles, et sont
 *     désormais RÉSOLUES — elles partaient à `itemId: null`, ce qui faisait
 *     sauter le filtre d'effet côté app.
 *
 *     Le palier compte DOUBLE sur les talismans : leurs passifs CHANGENT d'un
 *     palier à l'autre (Executioner's Charm : 3001 en 4★, 3023 en 6★), là où
 *     une famille d'armes garde le sien. Émettre le membre curé (4★) ferait
 *     filtrer sur un effet que le talisman 6★ du joueur ne porte pas — zéro
 *     build trouvé, sans un warning. C'est le 6★ qu'on émet, et c'est déjà
 *     l'effet que la fiche perso affiche.
 */
import type { GearBuild, GearPresets, LangDict, SetComboPiece } from '@contracts';
import { loadGearPresets, loadGearReco } from '@/lib/data/gear-reco';
import { withClassSuffix } from '@/lib/data/equipment';
import { getChaosModuleFile } from '@/lib/data/equipment-chaos';
import { buildNameWords } from '@/lib/data/gear-build-words';
import { buildName } from '@/lib/gear-build-name';
import { normalizeReactor } from '@/lib/stats';
import { makeT } from '@/i18n';
import en from '@/i18n/locales/en';
import weaponsData from '@data/generated/equipment/weapon.json';
import accessoryData from '@data/generated/equipment/accessory.json';
import talismanData from '@data/generated/equipment/talisman.json';
import setsData from '@data/generated/equipment/sets.json';
import familiesData from '@data/generated/equipment/families.json';
import passivesData from '@data/generated/equipment/passives.json';

/** Une pièce recommandée, dans le vocabulaire du solveur. */
export interface RecoGearStat {
  name: string;
  /** `GearPiece.itemId` du jeu, au palier MAX. `null` = non résolu (l'app
   *  saute le filtre d'effet et prévient). */
  itemId: number | null;
  /** Informatif seulement : plusieurs effets partagent la même icône. */
  effectIcon: string | null;
  /** OR-list de main stats acceptables pour cette pièce. */
  mainStat: string[];
}

/** Une condition d'un combo de sets (les conditions d'un combo sont en ET). */
export interface RecoSetStat {
  name: string;
  /** `armorSetId` en chaîne. `null` → l'app droppe le combo ENTIER. */
  setId: string | null;
  count: number;
}

export interface StructuredRecoBuild {
  /** OR-list d'alternatives. */
  Weapon?: RecoGearStat[];
  Amulet?: RecoGearStat[];
  /** OR-list d'alternatives. `mainStat` y est toujours vide : le curé ne
   *  recommande pas de main stat de talisman, seulement l'objet. */
  Talisman?: RecoGearStat[];
  /** OR-list de combos, chaque combo étant une ET-list de conditions. */
  Set?: RecoSetStat[][];
  /** Tiers ORDONNÉS, ex æquo dans un même tier. Tier 0 = priorité max. */
  SubstatPrio?: string[][];
  /** Réacteur Chaos : priorité de ses lignes, tiers ORDONNÉS comme `SubstatPrio`. */
  Reactor?: RecoReactorLine[][];
  /** Module Chaos : OR-list ORDONNÉE d'effets visés (le premier préféré). Le
   *  Module est celui de la classe du perso. */
  Module?: RecoModuleEffect[];
}

/** Une ligne de Réacteur, dans le vocabulaire du solveur. */
export interface RecoReactorLine {
  /** Clé moteur, même vocabulaire que `SubstatPrio` (`atkPct`, `dmgUp`…). */
  stat: string;
  /** Ligne ÉLÉMENTAIRE (buff `TARGET_ELEMENT`, combat seulement) : elle vaut
   *  contre une cible d'UN élément. La reco ne nomme pas l'élément : c'est
   *  celui de la cible. Seules `dmgUp` et `dmgReduce` en ont une. */
  element: boolean;
}

/** Un effet de Module visé. */
export interface RecoModuleEffect {
  /** Id d'effet du jeu sans niveau (`UO_MODULE_ATTACKER_01`). */
  effect: string;
  /** Informatif : texte EN du jeu au rang le plus fort, sans balises de
   *  couleur. `null` si l'id est inconnu des tables. */
  desc: string | null;
}

export interface StructuredCharacterReco {
  id: string;
  builds: Record<string, StructuredRecoBuild>;
}

interface EquipEntry {
  name: LangDict;
  star?: number;
  classLimit?: string | null;
  passives?: { id: string }[];
}
interface FamilyEntry {
  id: string;
  topId: string;
  ids: string[];
  stars: number[];
  classLimits: string[];
}

const SETS = setsData as unknown as Record<string, { name: { en: string } }>;
const PASSIVES = passivesData as unknown as Record<string, { icon?: string }>;
const FAMILIES = familiesData as unknown as Record<Slot, FamilyEntry[]>;

type Slot = 'weapon' | 'accessory' | 'talisman';

const TABLES: Record<Slot, Record<string, EquipEntry>> = {
  weapon: weaponsData as unknown as Record<string, EquipEntry>,
  accessory: accessoryData as unknown as Record<string, EquipEntry>,
  talisman: talismanData as unknown as Record<string, EquipEntry>,
};

/**
 * Libellé de stat du wiki → clé moteur du solveur. La partie GAUCHE est le
 * vocabulaire `abbr` de `solver/stat-keys.json` (L6) — garde en test
 * (`stat-keys.test.ts`, `RECO_STAT_LABELS ⊂ contractAbbrs()`) ; la partie
 * DROITE est celui de `GAME_STAT` de gear-solver
 * (`gear-solver/packages/core/src/stats.ts`), pas celui du contrat (`chc`,
 * `res`, `dmgInc`) : la table reste donc locale, et le contrat public de
 * `/api/reco/:id` ne bouge pas. Les alias historiques (crc, chd, res, dmgRed)
 * ne sont PAS acceptés en face : la traduction se fait ici.
 */
const STAT_KEY: Record<string, string> = {
  ATK: 'atk',
  'ATK%': 'atkPct',
  HP: 'hp',
  'HP%': 'hpPct',
  DEF: 'def',
  'DEF%': 'defPct',
  CHC: 'critRate', // ST_CRITICAL_RATE
  CHD: 'critDmg', // ST_CRITICAL_DMG_RATE
  SPD: 'spd', // ST_SPEED
  EFF: 'eff', // ST_BUFF_CHANCE
  RES: 'effRes', // ST_BUFF_RESIST
  'PEN%': 'pen', // ST_PIERCE_POWER_RATE
  'DMG UP%': 'dmgUp', // ST_DMG_BOOST
  'DMG RED%': 'dmgReduce', // ST_DMG_REDUCE_RATE
  'CDMG RED%': 'critDmgReduce', // ST_E_CRI_DMG_REDUCE
};

/** Libellés que `STAT_KEY` traduit (garde de `stat-keys.test.ts`). */
export const RECO_STAT_LABELS: readonly string[] = Object.keys(STAT_KEY);

/** Libellé → clé moteur ; le libellé brut est conservé s'il est inconnu (le
 *  solveur le rejettera bruyamment plutôt que de filtrer sur du faux). */
function toStatKey(label: string): string {
  return STAT_KEY[label] ?? label;
}

/**
 * Jetons des lignes de Réacteur (`REACTOR_LINES` de `src/lib/stats.ts`) →
 * ligne du solveur. EFF% et RES% sont des taux sur le Réacteur : le solveur
 * range ST_BUFF_CHANCE / ST_BUFF_RESIST sous `eff` / `effRes` quel que soit
 * l'`ApplyingType` (son `GAME_STAT`). Garde en test : chaque jeton est couvert.
 */
const REACTOR_KEY: Record<string, RecoReactorLine> = {
  'ATK%': { stat: 'atkPct', element: false },
  'DEF%': { stat: 'defPct', element: false },
  'HP%': { stat: 'hpPct', element: false },
  'DMG UP%': { stat: 'dmgUp', element: false },
  'DMG RED%': { stat: 'dmgReduce', element: false },
  CHD: { stat: 'critDmg', element: false },
  'CDMG RED%': { stat: 'critDmgReduce', element: false },
  'EFF%': { stat: 'eff', element: false },
  'RES%': { stat: 'effRes', element: false },
  'ELEM DMG UP%': { stat: 'dmgUp', element: true },
  'ELEM DMG RED%': { stat: 'dmgReduce', element: true },
};

/** Jetons que `REACTOR_KEY` traduit (garde de test contre `REACTOR_LINES`). */
export const RECO_REACTOR_TOKENS: readonly string[] = Object.keys(REACTOR_KEY);

/** « ELEM DMG UP%>ATK%=CHD » → tiers ordonnés ; un jeton inconnu passe brut. */
function parseReactorPrio(value: string | undefined): RecoReactorLine[][] | undefined {
  if (!value) return undefined;
  const tiers = normalizeReactor(value)
    .split('>')
    .map((tier) =>
      tier
        .split('=')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((t) => REACTOR_KEY[t] ?? { stat: t, element: false }),
    )
    .filter((tier) => tier.length > 0);
  return tiers.length > 0 ? tiers : undefined;
}

/** Texte EN au rang le plus fort de chaque effet de Module (`OptionGrade` 1 d'abord). */
let moduleDesc: Map<string, string> | null = null;
function moduleEffectDesc(effect: string): string | null {
  if (!moduleDesc) {
    moduleDesc = new Map();
    const all = Object.values(getChaosModuleFile().groups).flat();
    for (const o of [...all].sort((a, b) => a.level - b.level))
      if (!moduleDesc.has(o.effect))
        moduleDesc.set(o.effect, o.desc.en.replace(/<\/?color[^>]*>/g, ''));
  }
  return moduleDesc.get(effect) ?? null;
}

/** « PEN%/CHD » → `['pen', 'critDmg']` (alternatives acceptables). */
function parseMainStat(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean)
    .map(toStatKey);
}

/** « ATK>CHC=EFF>CHD » → tiers ordonnés de clés ex æquo. */
function parseSubstatPrio(value: string | undefined): string[][] | undefined {
  if (!value) return undefined;
  const tiers = value
    .split('>')
    .map((tier) =>
      tier
        .split('=')
        .map((s) => s.trim())
        .filter(Boolean)
        .map(toStatKey),
    )
    .filter((tier) => tier.length > 0);
  return tiers.length > 0 ? tiers : undefined;
}

// Index membre → famille, PAR SLOT et construit une fois : les tables et
// `families.json` sont du GÉNÉRÉ importé statiquement, ça ne bouge pas sous le
// process (à l'inverse du curé, relu au FS à chaque appel). Indexer par slot
// plutôt qu'à plat coûte trois lignes et rend impossible qu'un id partagé un
// jour entre deux tables aille chercher la famille de l'autre.
const familyIndex: Record<Slot, Map<string, FamilyEntry>> = {
  weapon: new Map(),
  accessory: new Map(),
  talisman: new Map(),
};
for (const slot of Object.keys(familyIndex) as Slot[]) {
  for (const f of FAMILIES[slot]) for (const id of f.ids) familyIndex[slot].set(id, f);
}

/**
 * Id du palier MAX pour un membre référencé — cf. l'en-tête. Un membre déjà au
 * palier max garde le sien : c'est le cas des variantes par classe (5 objets
 * distincts d'une même famille) et des familles mono-palier (Bloody Edge, 5★
 * sans 6★), que `topId` écraserait toutes sur un seul id.
 */
function canonicalId(id: string, slot: Slot): string | null {
  const entry = TABLES[slot][id];
  if (!entry) return null;
  const family = familyIndex[slot].get(id);
  if (!family) return id;
  return entry.star === Math.max(...family.stars) ? id : family.topId;
}

function resolveGear(pick: { id: string; mainStat?: string }, slot: Slot): RecoGearStat {
  const mainStat = parseMainStat(pick.mainStat);
  // Référence `!nom` non arbitrée dans l'admin : on la remonte telle quelle
  // plutôt que de la taire — l'app affiche un warning et saute ce filtre.
  if (pick.id.startsWith('!')) {
    return { name: pick.id.slice(1), itemId: null, effectIcon: null, mainStat };
  }
  const canonical = canonicalId(pick.id, slot);
  const entry = canonical ? TABLES[slot][canonical] : undefined;
  if (!canonical || !entry) {
    return { name: pick.id, itemId: null, effectIcon: null, mainStat };
  }
  // Variante par classe : le nom nu est ambigu (5 objets s'appellent
  // « Briareos's Recklessness »), on suffixe comme partout ailleurs.
  const family = familyIndex[slot].get(canonical);
  const name =
    family && family.classLimits.length > 1 && entry.classLimit
      ? withClassSuffix(entry.name, entry.classLimit).en
      : entry.name.en;
  const passiveId = entry.passives?.[0]?.id;
  return {
    name,
    itemId: Number(canonical),
    effectIcon: (passiveId ? PASSIVES[passiveId]?.icon : undefined) ?? null,
    mainStat,
  };
}

/** Nom court du set : le curé dit « Speed », la table « Speed Set ». */
function setName(setId: string): string {
  const raw = SETS[setId]?.name.en;
  return raw ? raw.replace(/\s+set$/i, '') : setId;
}

/** Les noms de builds partent en anglais, comme ceux des pièces. */
export const RECO_WORDS = buildNameWords('en', makeT(en));

/**
 * Le nom d'un build est sa CLÉ : deux builds au même nom, et le second
 * effacerait le premier. quick refuse d'en enregistrer ; s'il en passe un, il
 * sort suffixé (« Speed 2 »), comme un build que rien ne nomme (« Build »).
 */
function freeName(builds: Record<string, unknown>, name: string): string {
  const base = name || 'Build';
  let out = base;
  for (let n = 2; Object.hasOwn(builds, out); n++) out = `${base} ${n}`;
  return out;
}

/** Traduit des builds BRUTS (presets `$` résolus au passage) vers le contrat. */
export function toStructuredBuilds(
  rawBuilds: GearBuild[],
  presets: GearPresets,
): Record<string, StructuredRecoBuild> {
  const builds: Record<string, StructuredRecoBuild> = {};
  for (const build of rawBuilds) {
    const combos: SetComboPiece[][] = (build.sets ?? []).map(
      (c) => c.pieces ?? (c.preset ? (presets.sets[c.preset] ?? []) : []),
    );
    const substats = build.substats?.startsWith('$')
      ? presets.substats[build.substats.slice(1)]
      : build.substats;
    // Les talismans se réfèrent en vrac (ids ou `$preset`), sans main stat :
    // le curé recommande l'objet, pas la stat qu'il porte.
    const talismanIds = (build.talismans ?? []).flatMap((t) =>
      t.startsWith('$') ? (presets.talismans[t.slice(1)] ?? [t]) : [t],
    );
    builds[freeName(builds, buildName(combos, build.tags ?? [], RECO_WORDS))] = {
      Weapon: (build.weapons ?? []).map((w) => resolveGear(w, 'weapon')),
      Amulet: (build.amulets ?? []).map((a) => resolveGear(a, 'accessory')),
      Talisman: talismanIds.map((id) => resolveGear({ id }, 'talisman')),
      Set: combos.map((combo) =>
        combo.map((piece) => ({
          name: setName(piece.set),
          // Un set inconnu de la table est un id à qui on ne peut pas se fier :
          // `null` fait dropper le combo ENTIER côté app, ce qui vaut mieux
          // qu'une contrainte posée sur un set qui n'existe pas.
          setId: SETS[piece.set] ? piece.set : null,
          count: piece.count,
        })),
      ),
      SubstatPrio: parseSubstatPrio(substats),
      ...(build.reactor ? { Reactor: parseReactorPrio(build.reactor) } : {}),
      ...(build.module?.length
        ? { Module: build.module.map((effect) => ({ effect, desc: moduleEffectDesc(effect) })) }
        : {}),
    };
  }
  return builds;
}

/**
 * Recos d'un personnage au contrat public — `null` quand il n'en a AUCUNE
 * (l'app en fait un 404 et affiche « pas de preset », distinct d'une panne).
 */
export function getRecoStatPriorities(id: string): StructuredCharacterReco | null {
  const rawBuilds = loadGearReco()[id];
  if (!rawBuilds?.length) return null;
  const builds = toStructuredBuilds(rawBuilds, loadGearPresets());
  if (!Object.keys(builds).length) return null;
  return { id, builds };
}
