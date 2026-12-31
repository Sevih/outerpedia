/**
 * Extracteur DAMAGE #3 — BUFFS : le sous-ensemble de `BuffTemplet` ATTEIGNABLE
 * depuis les artefacts damage déjà émis (kits, éveil, monad, équipement,
 * artefacts, cibles) + les buffs d'affinité (`TrustBuffTemplet`) — jamais les
 * 10 838 lignes entières (mapping § 5). Les kits de MONSTRES référencent la
 * MÊME table (clé logique = colonne `BuffID`, ≠ `ID` de ligne) : les passifs
 * défensifs des cibles et les buffs d'état break entrent dans la fermeture.
 *
 * `BuffTemplet` ne porte AUCUNE colonne de référence vers d'autres buffs
 * (vérifié 03/08/2026) : la « fermeture transitive » du plan § 6 se réduit à
 * la résolution directe des refs collectées. Un `BuffID` peut avoir PLUSIEURS
 * lignes (`Level` — ex. les options principales d'EE, résolues au niveau
 * `enchant + 1`, spec § 17.5) : on émet toutes ses lignes, triées par niveau.
 *
 * Champs livrés : le sous-ensemble consommé par les formules (§ 9 familles,
 * § 14 valeur/stacks/soins, § 15 marqueurs d'équipement, § 5 CreateRate →
 * CheckResist) + déclencheurs/durées bruts. Les champs purement visuels
 * (effets, textes, icônes) sont hors périmètre (report-inputs § 4).
 */
import { isGroupType } from '../lib/buff';
import { loadTable, num, bool, splitCsv, type Row } from '../lib/tables';
import type { DamageCharactersData } from './characters';
import type { DamageGrowthData } from './growth';
import { isUnmodeledEquipSubType, type DamageEquipmentData } from './equipment';
import { singularityOptionGroups } from '../generators/singularity-options';
import type { DamageTargetsData } from './targets';

/** Une ligne de `BuffTemplet` (un niveau d'un buff), champs bruts non vides. */
export interface DamageBuffLevel {
  level: number;
  /** `BT_*` — la famille pilote la formule (§ 9 / § 14). */
  type: string;
  targetType: string;
  /** ‰ — proba de pose (`CheckProbabilityPermille` puis `CheckResist` § 5). */
  createRate: number;
  /** Valeur effective en combat = `value × stacks` (§ 14.1). */
  stackCount: number;
  buffDebuffType: string;
  stat?: string;
  applyingType?: string;
  value?: number;
  /** `LimitValue` — plafond du cumul par `BuffID` des familles `*_LIMIT`
   *  (164/165, spec § 9.1) ; absent = 0. */
  limitValue?: number;
  /** Skills déclencheurs/portée (`SKT_*`, CSV brut) — conditions d'application. */
  callerSkillType?: string;
  targetSkillType?: string;
  callerDamageId?: string;
  createType?: string;
  conditionType?: string;
  conditionValue?: number;
  /** Second seuil : nombre de stacks de `CASTER_STACK_OVER`, dont
   *  `conditionValue` est l'effet compté. */
  conditionValue2?: number;
  startCool?: number;
  cool?: number;
  turnDuration?: number;
  removeType?: string;
  hitOverCount?: number;
  ccType?: string;
  isIdOverlap?: boolean;
  isTypeOverlap?: boolean;
  /** `PriorityGroup` / `PriorityLevel` : un porteur n'a qu'un buff par groupe, le
   *  niveau le plus haut l'emporte (`CBuff`, `FindBuffByPriorityGroup`). Absents
   *  hors groupe, et d'un fichier antérieur au 31/12/2026. */
  priorityGroup?: number;
  priorityLevel?: number;
  additiveAttack?: boolean;
  removeOnCasterDie?: boolean;
  /** Marqueurs des passifs d'équipement (spec § 15). */
  isEquip?: boolean;
  isEquipBuff?: boolean;
  isCC?: boolean;
  isShield?: boolean;
  isDebuff?: boolean;
  isIgnoreImmune?: boolean;
  isIgnoreResist?: boolean;
  /** `ToolTipID` — JOINTURE vers le glossaire des effets (même espace d'ids
   *  que `conditionValue` des conditions `*_HAS_BUFF*`) : l'UI y résout nom,
   *  icône et description (ex. lignes DoT du résultat). Pas un champ visuel :
   *  c'est la clé de résolution, le visuel vit dans le glossaire. */
  tooltipId?: number;
  /** Une infobulle (`tooltipId`) mais AUCUNE icône : le joueur ne le voit pas
   *  au-dessus du personnage, alors que `GetBuffCount` du client le compte (sauf
   *  `NEUTRAL` et `NEUTRAL2`, jamais comptés, icône ou pas). */
  noIcon?: true;
}

/**
 * Enfants d'un groupe de buffs (`BuffGroupTemplet`), posés au niveau du parent,
 * une fois par PORTEUR du parent. Chaque pose refait le ciblage avec le
 * `targetType` de l'ENFANT (`CBuffManager.CreateBuff`) : un parent réservé aux
 * Strikers dont l'enfant vise `ENEMY_TEAM` sert toute l'équipe, une fois par Striker.
 */
export interface DamageBuffGroup {
  buffIds: string[];
  /** `IsAllCreate` : tous posés. Absent = un seul, tiré selon `rates`. */
  all?: true;
  /** Poids du tirage (‰), ordre de `buffIds` ; absent quand rien n'est tiré
   *  (`all`, ou un enfant unique à 1000). */
  rates?: number[];
}

export interface DamageBuffsData {
  /** `BuffID` → ses niveaux (toutes les lignes du templet, triées). */
  buffs: Record<string, DamageBuffLevel[]>;
  /** Groupes cités par les buffs `BT_GROUP*` émis : clé = leur `value`. Les lignes
   *  des enfants sont dans `buffs`. */
  groups: Record<string, DamageBuffGroup>;
  /** Paliers d'affinité (`TrustBuffTemplet`, ordre de la table) → `BuffID`. */
  trust: { id: string; buffId: string }[];
  /** `ToolTipGroupTemplet` : groupe → `ToolTipID` membres. Une condition `*_HAS_BUFF`
   *  lit sa valeur comme un groupe et cherche ses membres (`IsCheckHasBuff`). Seuls
   *  les groupes qui ne se réduisent pas à leur propre id ; ailleurs, groupe = son id.
   *  Absent d'un fichier antérieur au 20/12/2026. */
  tooltipGroups?: Record<string, number[]>;
  /** Refs collectées mais ABSENTES de `BuffTemplet` (réfs mortes du jeu). */
  unresolved: string[];
}

function buffLevel(r: Row): DamageBuffLevel {
  const opt = <T>(cond: boolean, key: string, val: T): Record<string, T> | object =>
    cond ? { [key]: val } : {};
  return {
    level: num(r.Level),
    type: r.Type ?? '',
    targetType: r.TargetType ?? '',
    createRate: num(r.CreateRate),
    stackCount: num(r.StackCount),
    buffDebuffType: r.BuffDebuffType ?? '',
    ...opt(!!r.StatType && r.StatType !== 'ST_NONE', 'stat', r.StatType),
    ...opt(!!r.ApplyingType && r.ApplyingType !== 'OAT_NONE', 'applyingType', r.ApplyingType),
    ...opt(!!r.Value && r.Value !== '0', 'value', num(r.Value)),
    ...opt(num(r.LimitValue) !== 0, 'limitValue', num(r.LimitValue)),
    ...opt(
      !!r.CallerSkillType && r.CallerSkillType !== 'SKT_NONE',
      'callerSkillType',
      r.CallerSkillType,
    ),
    ...opt(
      !!r.TargetSkillType && r.TargetSkillType !== 'SKT_NONE',
      'targetSkillType',
      r.TargetSkillType,
    ),
    ...opt(!!r.CallerDamageID && r.CallerDamageID !== '0', 'callerDamageId', r.CallerDamageID),
    ...opt(!!r.BuffCreateType && r.BuffCreateType !== 'NONE', 'createType', r.BuffCreateType),
    ...opt(
      !!r.BuffConditionType && r.BuffConditionType !== 'NONE',
      'conditionType',
      r.BuffConditionType,
    ),
    ...opt(
      !!r.BuffConditionValue && r.BuffConditionValue !== '0',
      'conditionValue',
      num(r.BuffConditionValue),
    ),
    ...opt(num(r.BuffConditionValue2) !== 0, 'conditionValue2', num(r.BuffConditionValue2)),
    ...opt(num(r.BuffStartCool) !== 0, 'startCool', num(r.BuffStartCool)),
    ...opt(num(r.BuffCool) !== 0, 'cool', num(r.BuffCool)),
    ...opt(num(r.TurnDuration) !== 0, 'turnDuration', num(r.TurnDuration)),
    ...opt(!!r.BuffRemoveType && r.BuffRemoveType !== 'NONE', 'removeType', r.BuffRemoveType),
    ...opt(num(r.HitOverCount) !== 0, 'hitOverCount', num(r.HitOverCount)),
    ...opt(!!r.BuffCCType && r.BuffCCType !== 'NONE', 'ccType', r.BuffCCType),
    ...opt(bool(r.IsIDOverlap), 'isIdOverlap', true),
    ...opt(bool(r.IsTypeOverlap), 'isTypeOverlap', true),
    ...opt(num(r.PriorityGroup) !== 0, 'priorityGroup', num(r.PriorityGroup)),
    ...opt(num(r.PriorityGroup) !== 0, 'priorityLevel', num(r.PriorityLevel)),
    ...opt(bool(r.AdditiveAttack), 'additiveAttack', true),
    ...opt(bool(r.RemoveOnCasterDie), 'removeOnCasterDie', true),
    ...opt(bool(r.IsEquip), 'isEquip', true),
    ...opt(bool(r.IsEquipBuff), 'isEquipBuff', true),
    ...opt(bool(r.IsCC), 'isCC', true),
    ...opt(bool(r.IsShield), 'isShield', true),
    ...opt(bool(r.IsDebuff), 'isDebuff', true),
    ...opt(bool(r.IsIgnoreImmune), 'isIgnoreImmune', true),
    ...opt(bool(r.IsIgnoreResist), 'isIgnoreResist', true),
    ...opt(!!r.ToolTipID && r.ToolTipID !== '0', 'tooltipId', num(r.ToolTipID)),
    ...opt(!!r.ToolTipID && r.ToolTipID !== '0' && !r.IconName, 'noIcon', true),
  };
}

/**
 * Buffs d'options DÉCRITES par le wiki et absentes des pièces du moteur : bonus
 * +15 de la Singularity (`equipment/singularity-options.json`), Chaos Reactor et
 * Chaos Module (`equipment/chaos-{reactor,module}.json`), Astral Prisms
 * (`astral-prisms.json`). Le calculateur lit ces fichiers pour proposer l'option,
 * et la ligne ici pour la calculer.
 */
export function wikiOptionBuffRefs(): Set<string> {
  const special = singularityOptionGroups();
  const main = new Set<string>();
  for (const i of loadTable('ItemTemplet')) {
    // Un prisme est une gemme : son unique option est un groupe de `ItemOptionTemplet`.
    if (i.ItemSubType?.startsWith('ITS_ASTRAL_PRISM_'))
      for (const g of splitCsv(i.SubOptionGroupID)) main.add(g);
    if (!isUnmodeledEquipSubType(i.ItemSubType ?? '')) continue;
    for (const g of splitCsv(i.MainOptionGroupID)) main.add(g);
    for (const g of splitCsv(i.SpecialOptionGroupID)) special.add(g);
  }
  const refs = new Set<string>();
  const take = (table: string, groups: Set<string>): void => {
    for (const r of loadTable(table))
      if (groups.has(r.GroupID ?? ''))
        for (const b of splitCsv(r.BuffID)) if (b !== '0') refs.add(b);
  };
  take('ItemSpecialOptionTemplet', special);
  take('ItemOptionTemplet', main);
  return refs;
}

/** Toutes les refs `BuffID` portées par les artefacts damage émis (CSV éclatés). */
export function collectBuffRefs(
  characters: DamageCharactersData,
  growth: DamageGrowthData,
  equipment: DamageEquipmentData,
  targets: DamageTargetsData,
): Set<string> {
  const refs = new Set<string>();
  const add = (v: string | undefined): void => {
    for (const b of splitCsv(v)) if (b !== '0') refs.add(b);
  };
  for (const s of Object.values(characters.skills))
    for (const l of s.levels) for (const b of l.buffIds) add(b);
  for (const c of Object.values(characters.characters)) add(c.dailyGiftBuffId);
  for (const s of Object.values(targets.skills))
    for (const l of s.levels) for (const b of l.buffIds) add(b);
  for (const t of Object.values(targets.targets))
    for (const b of t.rage?.breakBuffIds ?? []) add(b);
  for (const b of targets.rankBuffIds) add(b);
  for (const n of [...growth.awakening, ...growth.personalGift])
    for (const l of n.levels) add(l.buffId);
  for (const m of growth.monad) add(m.effect.buffId);
  for (const g of Object.values(equipment.optionGroups)) for (const o of g) add(o.buffId);
  for (const g of Object.values(equipment.specialGroups))
    for (const s of g) {
      for (const b of s.buffIds ?? []) add(b);
      add(s.twoPiece?.buffId);
      add(s.fourPiece?.buffId);
    }
  for (const a of equipment.artifacts) for (const b of a.buffIds) add(b);
  for (const t of loadTable('TrustBuffTemplet')) add(t.BuffID);
  for (const b of wikiOptionBuffRefs()) add(b);
  return refs;
}

export function buildDamageBuffs(
  characters: DamageCharactersData,
  growth: DamageGrowthData,
  equipment: DamageEquipmentData,
  targets: DamageTargetsData,
): DamageBuffsData {
  const { buffs, groups, unresolved } = damageBuffRows(
    collectBuffRefs(characters, growth, equipment, targets),
  );

  const trust = loadTable('TrustBuffTemplet')
    .map((t) => ({ id: t.ID, buffId: t.BuffID ?? '' }))
    .sort((a, b) => num(a.id) - num(b.id));

  return {
    buffs,
    groups,
    trust,
    tooltipGroups: tooltipGroupsOf(loadTable('ToolTipGroupTemplet')),
    unresolved,
  };
}

/** Groupes de `ToolTipGroupTemplet` qui ne se réduisent pas à leur propre id. */
export function tooltipGroupsOf(rows: Row[]): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const r of [...rows].sort((a, b) => num(a.ID) - num(b.ID))) {
    const members = splitCsv(r.ToolTipMember ?? '').map((m) => {
      if (!/^\d+$/.test(m))
        throw new Error(`ToolTipGroupTemplet ${r.ID} : membre « ${m} » non numérique`);
      return Number(m);
    });
    if (members.length === 1 && String(members[0]) === r.ID) continue;
    out[r.ID] = members;
  }
  return out;
}

function buffGroup(r: Row): DamageBuffGroup {
  const kids: { id: string; rate: number }[] = [];
  for (let i = 1; i <= 10; i++) {
    const id = r[`Child${i}_BID`];
    if (id) kids.push({ id, rate: num(r[`Child${i}_Rate`]) });
  }
  const all = bool(r.IsAllCreate);
  const drawn = !all && !(kids.length === 1 && kids[0].rate === 1000);
  return {
    buffIds: kids.map((k) => k.id),
    ...(all ? { all: true as const } : {}),
    ...(drawn ? { rates: kids.map((k) => k.rate) } : {}),
  };
}

/**
 * Lignes de `BuffTemplet` des ids demandés, niveaux triés, et des enfants de leurs
 * groupes (groupes imbriqués compris) ; `unresolved` = absents de la table.
 */
export function damageBuffRows(
  refs: ReadonlySet<string>,
): Pick<DamageBuffsData, 'buffs' | 'groups' | 'unresolved'> {
  const rowsById = new Map<string, Row[]>();
  for (const r of loadTable('BuffTemplet')) {
    const id = r.BuffID;
    if (!id) continue;
    const bucket = rowsById.get(id);
    if (bucket) bucket.push(r);
    else rowsById.set(id, [r]);
  }
  const groupRows = new Map(loadTable('BuffGroupTemplet').map((g) => [g.ID, g]));

  const wanted = new Set(refs);
  const groups: Record<string, DamageBuffGroup> = {};
  // Un Set se parcourt jusqu'aux ids ajoutés en route : la descente suit seule.
  for (const id of wanted)
    for (const r of rowsById.get(id) ?? []) {
      const key = r.Value ?? '';
      if (!isGroupType(r.Type) || groups[key]) continue;
      const row = groupRows.get(key);
      if (!row) throw new Error(`damage/buffs : groupe ${key} du buff ${id} introuvable`);
      groups[key] = buffGroup(row);
      for (const kid of groups[key].buffIds) wanted.add(kid);
    }

  const buffs: Record<string, DamageBuffLevel[]> = {};
  const unresolved: string[] = [];
  for (const id of [...wanted].sort()) {
    const rows = rowsById.get(id);
    if (!rows) {
      unresolved.push(id);
      continue;
    }
    buffs[id] = rows.map(buffLevel).sort((a, b) => a.level - b.level);
  }
  return { buffs, groups, unresolved };
}
