/**
 * Registre des CIBLES générées — le pont entre un fichier `data/generated/*` et
 * la façon de le RECONSTRUIRE à neuf (pour la revue de maintenance « le jeu a
 * bougé, qu'est-ce qui change ? »).
 *
 * L'orchestrateur (`build.ts`) écrit ces fichiers ; la revue, elle, a besoin de
 * reproduire le même contenu EN MÉMOIRE pour le confronter au committé. Une cible
 * = un fichier + un `build()` pur (+ un `select` optionnel quand l'entité vit
 * sous une clé d'un fichier partagé, ex. les effets dans `glossaries.json`).
 * Ajouter une entité = ajouter une ligne ici.
 */
import { buildCharacters } from './specs/character';
import { buildMonsters } from './specs/monster';
import { buildEquipment, type EquipmentData } from '../generators/equipment';
import { buildItemCatalog } from '../generators/item-catalog';
import { buildMonsterSkills } from '../generators/monster-skills';
import { buildEffectGlossary } from '../lib/effects';
import { fileStamp, tablesStamp } from '../lib/tables';
import { issuesMessage, type Issue } from './core/validate';

export interface GeneratedTarget {
  /** Identifiant CLI/route : `character`, `weapon`… */
  id: string;
  /** Libellé humain pour l'UI. */
  label: string;
  /** Chemin RELATIF dans `data/generated/`. */
  file: string;
  /** Reconstruit la donnée fraîche (clé d'entité → objet), comme `build.ts`. */
  build(): Record<string, unknown>;
  /**
   * Clé du sous-objet dans un fichier PARTAGÉ (défaut : le fichier entier est la
   * cible). Sert à la fois à la LECTURE (comparer ce sous-objet) et à l'ÉCRITURE
   * (n'écraser QUE ce sous-objet, pas le reste du fichier) — les effets vivent
   * sous `glossaries.json`.effects, les autres clés du glossaire (classes,
   * éléments…) ne doivent pas être touchées par un accept.
   */
  subKey?: string;
  /**
   * Cible en LECTURE : la revue la montre (ce que l'extraction fraîche
   * changerait), mais rien ne l'écrit par ici — `acceptTarget` et `acceptMinor`
   * la refusent. Pour un fichier qui ne part qu'avec un autre : les skills de
   * monstres suivent leurs monstres (promotion du trio à rétention de
   * `promote.ts`, ou « Intégrer » d'un monstre, qui écrit ses skills avec lui).
   */
  readOnly?: true;
}

/**
 * `buildEquipment` reconstruit TOUS les slots d'un coup (lourd, lit le FS) et
 * six cibles s'en servent : mémoïsé sur les tables (un refresh les réécrit
 * toutes → sentinelle TextSystem) pour ne le payer qu'une fois par chargement.
 */
let equipCache: { stamp: string; data: EquipmentData } | undefined;
function equipment(): EquipmentData {
  const stamp = tablesStamp(['TextSystem']);
  if (!equipCache || equipCache.stamp !== stamp) equipCache = { stamp, data: buildEquipment() };
  return equipCache.data;
}

/**
 * Le build d'équipement ENTIER, mémoïsé comme les cibles : la fiche d'une
 * famille, d'un EE ou d'un set lue du FRAIS (`gear-sheet.ts`) a besoin des
 * familles, des pools et des passifs en plus du slot de sa cible.
 */
export const freshEquipment = (): EquipmentData => equipment();

const equipTarget = (id: string, label: string, key: keyof EquipmentData): GeneratedTarget => ({
  id,
  label,
  file: `equipment/${String(key)}.json`,
  build: () => equipment()[key] as Record<string, unknown>,
});

/**
 * Catalogue d'items UNIFIÉ (items + goods + costumes + overlay curé baké) — la
 * forme exacte de `items.json` (cf. build.ts). Lourd (trois générateurs + le
 * curé) → mémoïsé sur les tables d'items ET le curé éditable (l'éditeur d'items
 * réécrit `data/curated/items.json`, la revue doit le refléter).
 */
let itemCache: { stamp: string; data: Record<string, unknown> } | undefined;
function itemCatalog(): Record<string, unknown> {
  const stamp = `${tablesStamp(['TextItem'])}|${fileStamp('data/curated/items.json')}`;
  if (!itemCache || itemCache.stamp !== stamp) itemCache = { stamp, data: buildItemCatalog() };
  return itemCache.data;
}

/**
 * `buildCharacters`/`buildMonsters` reconstruisent TOUTE l'entité en mémoire
 * (≈15 tables, `prepare` sur chaque ligne, résolution buffs/textes/pool d'images) :
 * lourd, et la revue enchaîne plusieurs appels par cible et par session
 * (`reviewAll`, puis `reviewTarget`/`acceptTypos`…). Mémoïsé sur les tables comme
 * `equipment` — un refresh les réécrit TOUTES (sentinelle `TextSystem`). Ni l'un
 * ni l'autre ne lit de curé éditable (tout vient de `.gamedata`) → rien à ajouter
 * à l'empreinte, contrairement à `itemCatalog`. Le résultat est traité en LECTURE
 * SEULE par la revue, comme les caches equipment/item existants.
 */
/** La revue montre et n'arrête rien ; c'est `datagen:build` qui refuse. */
const warnIssues = (what: string, issues: readonly Issue[]): void => {
  const message = issuesMessage(what, issues);
  if (message) console.warn(`⚠ ${message}`);
};

let charCache: { stamp: string; data: ReturnType<typeof buildCharacters> } | undefined;
function characters(): ReturnType<typeof buildCharacters> {
  const stamp = tablesStamp(['TextSystem']);
  if (!charCache || charCache.stamp !== stamp) {
    charCache = { stamp, data: buildCharacters() };
    warnIssues('Personnages', charCache.data.issues);
  }
  return charCache.data;
}

let monsterCache: { stamp: string; data: ReturnType<typeof buildMonsters> } | undefined;
function monsters(): ReturnType<typeof buildMonsters> {
  const stamp = tablesStamp(['TextSystem']);
  if (!monsterCache || monsterCache.stamp !== stamp) {
    monsterCache = { stamp, data: buildMonsters() };
    warnIssues('Monstres', monsterCache.data.issues);
  }
  return monsterCache.data;
}

/**
 * Le catalogue des skills de monstres, comme `build.ts` l'écrit dans
 * `monster-skills.json`. La spec monstre ne le produit pas (elle ne fait que
 * RÉFÉRENCER les skills par id) : c'est un générateur à part, léger (deux
 * tables et l'index des buffs), mémoïsé sur les tables comme les autres.
 */
let monsterSkillCache:
  { stamp: string; data: ReturnType<typeof buildMonsterSkills>['skills'] } | undefined;
function monsterSkills(): ReturnType<typeof buildMonsterSkills>['skills'] {
  const stamp = tablesStamp(['TextSystem']);
  if (!monsterSkillCache || monsterSkillCache.stamp !== stamp)
    monsterSkillCache = { stamp, data: buildMonsterSkills().skills };
  return monsterSkillCache.data;
}

export const TARGETS: GeneratedTarget[] = [
  {
    id: 'character',
    label: 'Personnages',
    file: 'characters.json',
    build: () => characters().characters as unknown as Record<string, unknown>,
  },
  {
    id: 'monster',
    label: 'Monstres',
    file: 'monsters.json',
    build: () => monsters().monsters as unknown as Record<string, unknown>,
  },
  {
    id: 'monster-skill',
    label: 'Skills de monstres',
    file: 'monster-skills.json',
    readOnly: true,
    build: () => monsterSkills() as unknown as Record<string, unknown>,
  },
  {
    id: 'effect',
    label: 'Effets',
    // Les effets ne sont pas un fichier dédié : ils vivent sous `.effects` du
    // glossaire partagé (cf. build.ts) → on cible ce sous-objet (lecture ET
    // écriture ne touchent que `.effects`).
    file: 'glossaries.json',
    subKey: 'effects',
    build: () => Object.fromEntries(buildEffectGlossary().effects),
  },
  equipTarget('ee', 'EE', 'ee'),
  equipTarget('weapon', 'Armes', 'weapon'),
  equipTarget('amulet', 'Amulettes', 'accessory'),
  equipTarget('armor', 'Armures', 'armor'),
  equipTarget('helmet', 'Casques', 'helmet'),
  equipTarget('gloves', 'Gants', 'gloves'),
  equipTarget('shoes', 'Bottes', 'shoes'),
  equipTarget('talisman', 'Talismans', 'talisman'),
  equipTarget('set', 'Sets', 'sets'),
  {
    id: 'item',
    label: 'Items',
    file: 'items.json',
    build: () => itemCatalog(),
  },
];

export function getTarget(id: string): GeneratedTarget | undefined {
  return TARGETS.find((t) => t.id === id);
}
