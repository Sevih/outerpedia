/**
 * CROISSANCE CHAOS du héros — ce que la fiche affichée ne montre pas :
 *   - Personal Gift : les deux nœuds qui pèsent sur le coup (avantage
 *     d'élément, cible en break) ; les nœuds de stat sont dans la fiche ;
 *   - Astral Prisms (Reactor et Module, trois par pièce) : des stats que le jeu
 *     n'ajoute que dans leur contenu, Dimensional Singularity ou Chaos Rift ;
 *   - Gift Infusion : +20 ou +40 % de dégâts pour la journée, un seul héros du
 *     compte par jour ;
 *   - option du Chaos Module : dégâts d'un skill, d'une portée, ou sous
 *     condition de stat ;
 *   - bonus +15 de l'arme et de l'accessoire : dégâts contre un élément, ou
 *     dans la Dimensional Singularity. Celui qui vaut partout est déjà dans la
 *     fiche, il ne se choisit pas.
 *
 * Rien n'est en dur hors des ids : montants et conditions viennent de
 * buffs.json, classés par le collecteur commun (gear.ts).
 */
import {
  makeCollector,
  pickBuffRow,
  type FightFacts,
  type GearPassivesInfo,
  type QuirkNode,
} from './gear';
import type { DamageBuffsData } from './inputs';
import type { Element } from './types';

/** Nœuds du Personal Gift saisis : avantage d'élément, cible en break. */
export const PERSONAL_GIFT_NODES = { win: '1003', break: '1004' } as const;
export type PersonalGiftNode = keyof typeof PERSONAL_GIFT_NODES;
export const PERSONAL_GIFT_MAX = 5;

/** Prismes portés : trois dans le Reactor, trois dans le Module. */
export const PRISM_SLOTS = 6;
/** Stats de prisme qui peuvent peser sur un coup → fin de leur id de buff. */
export const PRISM_STATS = {
  atk: 'ATK',
  damage_boost: 'DMGUP',
  def: 'DEF',
  hp: 'HP',
  speed: 'SPEED',
} as const;
export type PrismStat = keyof typeof PRISM_STATS;
/** Niveau d'un prisme = nombre de prismes de son élément dans sa pièce. */
export const PRISM_MAX_LEVEL = 3;

/** Contenu des prismes par mode d'encounters — ailleurs, ils ne comptent pas. */
export const PRISM_CONTENT: Record<string, 'SINGULARITY' | 'CHAOS_LIFT'> = {
  monad_battle_2: 'SINGULARITY',
  chaos_rift: 'CHAOS_LIFT',
};

export interface PrismPick {
  stat: PrismStat;
  level: number;
}

export interface ChaosGrowthInput {
  personalGift?: Partial<Record<PersonalGiftNode, number>>;
  prisms?: PrismPick[];
  /** Option du Chaos Module (id de buffs.json). */
  moduleBuffId?: string;
  /** Bonus +15 de l'arme et de l'accessoire (ids de buffs.json). */
  ascensionBuffIds?: string[];
  /** Gift Infusion active sur ce héros aujourd'hui. */
  infusion?: boolean;
}

const MODULE_PREFIX = 'BID_CHAOS_MODULE_';
const ASCENSION_PREFIX = 'Singularity_equip_dmg_';

/** Code court d'un prisme dans z : stat puis niveau (`atk3`). */
export const prismCode = (p: PrismPick): string => `${p.stat}${p.level}`;

/** Prisme d'un code de z ; `undefined` si la stat ou le niveau n'existe pas. */
export function parsePrismCode(code: unknown): PrismPick | undefined {
  const m = typeof code === 'string' ? /^([a-z_]+)([1-9])$/.exec(code) : null;
  if (!m || !Object.hasOwn(PRISM_STATS, m[1])) return undefined;
  const level = Number(m[2]);
  return level <= PRISM_MAX_LEVEL ? { stat: m[1] as PrismStat, level } : undefined;
}

/** Code court d'une option de module dans z, et retour. */
export const moduleCode = (buffId: string): string => buffId.replace(MODULE_PREFIX, '');
export const moduleBuffId = (code: unknown): string | undefined =>
  typeof code === 'string' && /^[A-Z]+(_\d{1,2}){1,2}$/.test(code)
    ? `${MODULE_PREFIX}${code}`
    : undefined;

/**
 * Une option de module pèse-t-elle sur le rapport ? Les mêmes lectures que le
 * moteur : un `BT_DMG` du porteur (hors celui des seules attaques duo), ou une
 * perte de PV posée à l'ennemi au lancement d'un skill (Ranger, § 14.5, lue par
 * `collectSlotHpLosses`). Le reste (priorité, soins, réductions subies,
 * prolongation de débuffs) ne change aucune ligne.
 */
export function moduleOptionWeighs(
  row: DamageBuffsData['buffs'][string][number] | undefined,
): boolean {
  if (!row) return false;
  if (row.type === 'BT_DMG')
    return !(row.callerSkillType ?? 'SKT_ALL').split(',').every((c) => c.startsWith('SKT_BACKUP'));
  return (
    row.type.startsWith('BT_REVERSE_HEAL_BASED_') &&
    (row.targetType ?? '').startsWith('ENEMY') &&
    (row.createType === 'SKILL_START' || row.createType === 'SKILL_FINISH')
  );
}

/**
 * Le Chaos Module est réservé à SA classe (un objet par classe,
 * `chaos-module.json`) : le code de l'option la porte
 * (`BID_CHAOS_MODULE_RANGER_…` ↔ `CCT_RANGER`). Classe du porteur inconnue :
 * rien n'est retiré.
 */
export function moduleFitsClass(buffId: string, cls: string | undefined): boolean {
  if (cls === undefined) return true;
  const m = /^BID_CHAOS_MODULE_([A-Z]+)_/.exec(buffId);
  return !m || `CCT_${m[1]}` === cls;
}

/** Code court d'un bonus +15 dans z (`singularity_19`, `earth_3`), et retour. */
export const ascensionCode = (buffId: string): string => buffId.replace(ASCENSION_PREFIX, '');
export const ascensionBuffId = (code: unknown): string | undefined =>
  typeof code === 'string' && /^(?!common|reduce)[a-z]+(_skill03)?_\d{1,2}$/.test(code)
    ? `${ASCENSION_PREFIX}${code}`
    : undefined;

/** Les buffs de la croissance Chaos, classés contre ce scénario. */
export function resolveChaosGrowth(
  growth: ChaosGrowthInput,
  giftNodes: readonly QuirkNode[],
  buffs: DamageBuffsData,
  char: { element: Element; class?: string; dailyGiftBuffId?: string },
  defenderElement: Element,
  mode: string | undefined,
  metConditions?: ReadonlySet<string>,
  fight?: FightFacts,
): GearPassivesInfo {
  const { info, feed, feedBuff } = makeCollector(
    buffs,
    char.element,
    defenderElement,
    metConditions,
    fight,
    undefined,
    char.class,
  );
  for (const [key, id] of Object.entries(PERSONAL_GIFT_NODES)) {
    const level = growth.personalGift?.[key as PersonalGiftNode] ?? 0;
    if (level < 1) continue;
    const buffId = giftNodes
      .find((n) => n.id === id)
      ?.levels.find((l) => l.level === level)?.buffId;
    if (buffId) feedBuff('gift', id, buffId, 1);
    else
      info.unresolved.push({
        source: 'gift',
        sourceId: id,
        buffId: id,
        reason: 'nœud absent des tables',
      });
  }
  const content = mode !== undefined ? PRISM_CONTENT[mode] : undefined;
  if (content !== undefined)
    for (const p of growth.prisms ?? []) {
      const buffId = `BID_ASTRAL_PRISM_${content}_${PRISM_STATS[p.stat]}`;
      feedBuff('prism', prismCode(p), buffId, p.level);
    }
  if (growth.moduleBuffId !== undefined) {
    if (moduleFitsClass(growth.moduleBuffId, char.class))
      feedBuff('module', growth.moduleBuffId, growth.moduleBuffId, 1);
    else
      info.unresolved.push({
        source: 'module',
        sourceId: growth.moduleBuffId,
        buffId: growth.moduleBuffId,
        reason: "module d'une autre classe",
      });
  }
  for (const id of growth.ascensionBuffIds ?? []) feedBuff('ascension', id, id, 1);
  const infusionId = growth.infusion ? char.dailyGiftBuffId : undefined;
  if (infusionId !== undefined) {
    const row = pickBuffRow(buffs.buffs[infusionId] ?? [], 1);
    // Un premium que la fiche du héros ne montre pas : versé comme un BT_STAT.
    if (row) feed('infusion', infusionId, infusionId, { ...row, type: 'BT_STAT' });
  }
  return info;
}

/**
 * Le héros infusé compte DEUX FOIS les bonus de stats qu'il donne à l'équipe
 * (stat principale du talisman, transcendance, EE) ; ses alliés, une seule.
 * Mesuré le 20/12/2026 sur Skadi : 62 042 PV en combat sans infusion, 67 353
 * avec. Sans doute un oubli du jeu : s'il le corrige, retirer cette fonction et
 * son appel suffit.
 *
 * Après un changement de forme (`changeType`), le jeu retire les bonus d'équipe
 * de la nouvelle forme : plus rien n'est doublé. Seuls les PV max de Demiurge
 * Luna (`ON_ACTIVE_SKILL_2`) restent ceux de l'ancienne forme, donc doublés.
 * Lu dans le client, PAS mesuré en jeu.
 */
export function addInfusedTeamBonuses(
  info: GearPassivesInfo,
  wearer: readonly (GearPassivesInfo | undefined)[],
  changeType?: string,
): void {
  for (const { sourceId, buffId, row } of wearer.flatMap((i) => i?.teamPremium ?? [])) {
    const kept =
      changeType === undefined || (changeType === 'ON_ACTIVE_SKILL_2' && row.stat === 'ST_HP');
    if (!kept) continue;
    info.entries.push({
      source: 'infusion',
      sourceId,
      buffId,
      side: 'attacker',
      buff: {
        type: 'BT_STAT',
        stat: row.stat,
        applyingType: row.applyingType,
        value: row.value,
      },
      active: true,
    });
  }
}
