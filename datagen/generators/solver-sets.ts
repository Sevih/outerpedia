/**
 * SOLVER, partie équipement porté : `sets.json`, `singularity-options.json`,
 * `chaos-module-options.json`, `chaos-equipment.json` et `ee-passives.json`. Le contrat
 * est décrit en tête de `solver.ts`, qui émet ces fichiers.
 */
import {
  isStatSheetBuff,
  loadBuffGroups,
  loadBuffIndex,
  setBuffId,
  setBuffLevel,
} from '../lib/buff';
import { bool, splitCsv, type Row } from '../lib/tables';
import { moduleOptionGradeOf } from './chaos-equipment';
import { singularityOptionGroups } from './singularity-options';
import type { SolverScrap } from './solver';
import { SLOT_OF, type LaunchSkill } from './solver-launch-pen';

// ---- vue « sets » injectée depuis buildEquipment() (même build, source unique) --
interface SetsViewEffect {
  desc?: { en?: string };
  stat?: string;
  value?: string;
}
export interface SolverSetsView {
  [groupId: string]: {
    icon?: string;
    tiers: ({ '2p'?: SetsViewEffect | null; '4p'?: SetsViewEffect | null } | null)[];
  };
}

// Prose des bonus de set : desc du JEU quand la vue en a une (sets à buff —
// Revenge…), sinon SYNTHÈSE « <Label> +<valeur> » depuis le {stat, value} de
// la vue — le libellé historique exact (contrat de la référence gear-solver).
const SET_STAT_LABEL: Record<string, string> = {
  atk: 'Attack',
  def: 'Defense',
  hp: 'Health',
  critical_rate: 'Crit Chance',
  buff_chance: 'Effectiveness',
  buff_resist: 'Resilience',
  counter_rate: 'Counterattack Chance',
  enemy_critical_dmg_reduce: 'Crit DMG Reduc',
  vampiric: 'Lifesteal',
  pierce_power_rate: 'Penetration',
  critical_dmg: 'Crit DMG',
  speed: 'Speed',
  enter_bp: 'Gains AP at the start of battle',
};
function setProse(e: SetsViewEffect | null | undefined): string | null {
  if (!e) return null;
  if (e.desc?.en) return e.desc.en;
  if (e.stat && e.value != null) {
    const label = SET_STAT_LABEL[e.stat];
    if (label) return `${label} +${e.value}`;
  }
  return null;
}

// ---- helpers fidèles à l'ancien build.mjs ---------------------------------------
/** Tables et résultats de `buildSolver` dont cette partie a besoin. */
export interface SolverSetsInputs {
  itemTemplet: Row[];
  /** `ItemSpecialOptionTemplet`. */
  specialOptRows: Row[];
  /** `ItemOptionTemplet`. */
  itemOptionRows: Row[];
  buffTemplet: Row[];
  setsView: SolverSetsView;
  textItem: Map<string, string | null>;
  textSkill: Map<string, string | null>;
  /** `buffs.json` : tout buff de prisme doit y être. */
  buffs: Record<string, unknown>;
  /** Vente et désassemblage de chaque pièce Chaos, par id. */
  chaosScrap: Map<string, SolverScrap>;
}

export function buildSolverSets({
  itemTemplet,
  specialOptRows,
  itemOptionRows,
  buffTemplet,
  setsView,
  textItem,
  textSkill,
  buffs,
  chaosScrap,
}: SolverSetsInputs) {
  const buffByID = new Map<string, Row>();
  for (const b of buffTemplet) {
    const cur = buffByID.get(b.BuffID ?? '');
    if (!cur || Number(b.Level) > Number(cur.Level)) buffByID.set(b.BuffID ?? '', b);
  }
  // `p2` / `p4` = stat de FICHE du palier, `null` quand il n'en a pas. Seul un
  // effet `IOT_STAT` en est une : le client verse les `IOT_BUFF` de set dans
  // `m_ItemSetBuffTempletList` (`CCharacterData.CreateBuffSetItem`), que
  // `GetStatPremiumBuffList` ne lit pas, et `CStatValue.SetSetItemValue` ignore
  // tout ce qui n'est pas `IOT_STAT`. Les effets de combat des sets
  // (Pulverization, Weakness, Augmentation, Immunity, Revenge…) n'ont donc
  // aucun `p2` / `p4` ; ils sont dans `combatEffects`, pour l'affichage
  // seulement. La prose `p2_desc` / `p4_desc` les décrit.
  function resolveSetEffectEntry(
    optionType: string | undefined,
    stat: string | undefined,
    ap: string | undefined,
    value: string | undefined,
  ): { st: string; ap?: string; v: number } | null {
    if (optionType !== 'IOT_STAT' || !stat || stat === 'ST_NONE') return null;
    return { st: stat, ap, v: Number(value) };
  }
  // `combatEffects` : effets `IOT_BUFF` d'un palier, pour l'affichage seulement
  // (cf. en-tête de `solver.ts`). Ligne du client : niveau = `BuffLevel_xP + 1`, ligne de plus
  // haut `Level` ≤ ce niveau (à égalité, la dernière) ; `BT_GROUP` déplié comme
  // `resolveBuffEffects` (equipment.ts).
  interface CombatEffect {
    buffId: string;
    type: string;
    st?: string;
    ap?: string;
    v?: number;
    target: string;
    cond?: string;
    /** Chaos Modules seulement, cf. `moduleGateOf`. */
    skills?: LaunchSkill[];
    dualOnly?: true;
    condStat?: string;
  }
  const setBuffRows = loadBuffIndex();
  const setBuffGroups = loadBuffGroups();
  function setBuffRowAt(buffId: string, level: number): Row | undefined {
    let best: Row | undefined;
    for (const r of setBuffRows.get(buffId) ?? []) {
      const lv = Number(r.Level);
      if (lv <= level && (!best || lv >= Number(best.Level))) best = r;
    }
    return best;
  }
  function combatEffectsOf(buffId: string, level: number, depth = 0): CombatEffect[] {
    if (depth > 4) throw new Error(`solver : BT_GROUP trop profond sous ${buffId}`);
    const b = setBuffRowAt(buffId, level);
    if (!b) throw new Error(`solver : buff de set ${buffId} sans ligne de niveau ≤ ${level}`);
    if (b.Type === 'BT_GROUP') {
      const grp = setBuffGroups.get(b.Value ?? '');
      if (!grp) throw new Error(`solver : groupe ${b.Value} du buff de set ${buffId} absent`);
      return grp.kids.flatMap((kid) => combatEffectsOf(kid, level, depth + 1));
    }
    return [
      {
        buffId: b.BuffID,
        type: b.Type,
        ...(b.StatType && b.StatType !== 'ST_NONE' ? { st: b.StatType } : {}),
        ...(b.ApplyingType ? { ap: b.ApplyingType } : {}),
        ...(b.Value ? { v: Number(b.Value) } : {}),
        target: b.TargetType,
        ...(b.BuffConditionType && b.BuffConditionType !== 'NONE'
          ? { cond: b.BuffConditionType }
          : {}),
      },
    ];
  }
  function setCombatEffects(s: Row, piece: '2P' | '4P'): CombatEffect[] | null {
    const buffId = setBuffId(s, piece);
    if (s[`OptionType_${piece}`] !== 'IOT_BUFF' || !buffId) return null;
    return combatEffectsOf(buffId.trim(), setBuffLevel(s, piece));
  }
  // GroupIDs des EE : la 1re part de l'UniqueOptionID d'un item EXCLUSIVE.
  const eeGroupIds = new Set<string>();
  for (const it of itemTemplet) {
    if (it.ItemSubType !== 'ITS_EQUIP_EXCLUSIVE') continue;
    for (const g of String(it.UniqueOptionID ?? '').split(',')) if (g) eeGroupIds.add(g);
  }

  interface SetOut {
    name: string | null;
    desc: string | null;
    levels: {
      level: number;
      p2: { st: string; ap?: string; v: number } | null;
      p4: { st: string; ap?: string; v: number } | null;
      p2_desc: string | null;
      p4_desc: string | null;
      breakLimitCounts: number[];
      ignoreLowSet: boolean;
      combatEffects: { p2: CombatEffect[] | null; p4: CombatEffect[] | null };
    }[];
  }
  const sets: Record<string, SetOut> = {};
  const singularityOptions: Record<string, unknown> = {};
  const eePassives: Record<
    string,
    { levelThreshold: number; st?: string; ap?: string; v: number }[]
  > = {};
  // Options de Chaos Module (ajout 1.4.23, `schema` inchangé) : une entrée par
  // LIGNE d'`ItemSpecialOptionTemplet` des groupes portés par un Module
  // (`SpecialOptionGroupID`), clé = `ID` de ligne = `WSItemData.SpecialOptionID`
  // d'un Module en jeu. `level` 1 = le plus fort ; `grade` = `OptionGrade`, le
  // rang affiché (1 = SSS … 10 = E, `SYS_SPECIAL_EQUIP_OPTION_GRADE_n` ; ajout
  // 13/12/2026, `schema` inchangé) : il diffère de `level` pour les Modules
  // Rares (groupes 34000 à 34400 : niveau 1 à 5 = rang 6 à 10), 335001 (1 / 6)
  // et les groupes 33601 à 33605 (2 / 7) ; égal seulement pour les Uniques
  // (33000 à 33400), d'où un champ à part ; `classLimit` = `CCT_*` brut ;
  // `effect` = clé de l'effet commune à ses niveaux (`DescID` sans le niveau) ;
  // `combatOnly` = `!isStatSheetBuff` (aucun au 08/12/2026 : effets de combat) ;
  // `combatEffects` = le buff déplié comme ceux des sets. Le client les ignore
  // en PvP et en RTA (`IsChaosGrowthExcludedContent`).
  // Ajout 20/12/2026 (`schema` inchangé), sur l'entrée de `combatEffects` :
  // `skills` = attaques servies (absent : toutes) ; `dualOnly` = la Dual Attack
  // seulement ; `condStat` = stat comparée par `cond` (`ST_*`, la cible au plus égale
  // au porteur pour `TARGET_UNDER_COMPARE_TO_STAT_CASTER`).
  const COMPARED_STAT_TYPE: Record<number, string> = {
    4: 'ST_ATK',
    15: 'ST_BUFF_CHANCE',
    16: 'ST_BUFF_RESIST',
  };
  function moduleGateOf(b: Row): Pick<CombatEffect, 'skills' | 'dualOnly' | 'condStat'> {
    const callers = splitCsv(b.CallerSkillType).filter((c) => c !== 'SKT_ALL');
    const dual = callers.length > 0 && callers.every((c) => c.startsWith('SKT_BACKUP_'));
    const skills = dual ? [] : callers.map((c) => SLOT_OF[c]);
    if (skills.some((s) => !s))
      throw new Error(`solver : Chaos Module ${b.BuffID}, attaques ${b.CallerSkillType}`);
    const compares = b.BuffConditionType?.endsWith('_COMPARE_TO_STAT_CASTER');
    const condStat = compares ? COMPARED_STAT_TYPE[Number(b.BuffConditionValue)] : undefined;
    if (compares && !condStat)
      throw new Error(`solver : Chaos Module ${b.BuffID}, stat ${b.BuffConditionValue} comparée`);
    return {
      ...(skills.length ? { skills } : {}),
      ...(dual ? { dualOnly: true } : {}),
      ...(condStat ? { condStat } : {}),
    };
  }
  function chaosModuleOptionsOf(items: Row[], rows: Row[]): Record<string, unknown> {
    const classOfGroup = new Map<string, string>();
    for (const it of items)
      if (it.ItemSubType === 'ITS_EQUIP_CHAOS_MODULE' && it.SpecialOptionGroupID)
        classOfGroup.set(it.SpecialOptionGroupID, it.ClassLimit ?? 'CCT_NONE');
    // Une option qu'aucun Module ne tire plus reste servie : les pièces déjà possédées
    // la portent encore (335001, Starter 310005 d'avant le patch du 22/12/2026). Sa
    // classe est celle des options tirées du même effet.
    const effectOf = (s: Row): string => String(s.DescID ?? '').replace(/_\d+$/, '');
    const classOfEffect = new Map<string, string>();
    for (const s of rows) {
      const cls = classOfGroup.get(s.GroupID ?? '');
      if (cls) classOfEffect.set(effectOf(s), cls);
    }
    const out: Record<string, unknown> = {};
    for (const s of rows) {
      let classLimit = classOfGroup.get(s.GroupID ?? '');
      if (!classLimit) {
        if (!s.BuffID?.startsWith('BID_CHAOS_MODULE_')) continue;
        classLimit = classOfEffect.get(effectOf(s));
        if (!classLimit)
          throw new Error(`solver : option de Chaos Module ${s.ID} plus tirée, classe inconnue`);
      }
      const buff = s.BuffID ? buffByID.get(s.BuffID) : undefined;
      if (s.OptionType !== 'IOT_BUFF' || !s.BuffID || !buff)
        throw new Error(`solver : option de Chaos Module ${s.ID} sans buff résolu`);
      const grade = moduleOptionGradeOf(s);
      out[s.ID] = {
        group: s.GroupID,
        classLimit,
        effect: effectOf(s),
        level: Number(s.Level),
        grade,
        weight: Number(s.Rate),
        buffId: s.BuffID,
        name: textSkill.get(s.NameID ?? '') ?? null,
        desc: textSkill.get(s.DescID ?? '') ?? null,
        combatOnly: !isStatSheetBuff(buff),
        combatEffects: combatEffectsOf(s.BuffID, 1).map((e) => {
          const b = setBuffRowAt(e.buffId, 1);
          return b ? { ...e, ...moduleGateOf(b) } : e;
        }),
      };
    }
    return out;
  }
  // Équipement Chaos (ajout 11/12/2026, `schema` inchangé) : ce qui relie une
  // pièce Chaos en jeu aux lignes déjà servies par id. Valeurs : `options.json`
  // (Reactor : ids de `WSItemData.OptionList`, pas de facteur d'amélioration,
  // aucune table d'enchant pour ces sous-types) et `buffs.json` ; effets de
  // Module : `chaos-module-options.json`. Le client ignore tout en PvP et RTA.
  // Ajout 13/12/2026 (carte « Scrap value » de Gear Solver, `schema` inchangé) : `canSell`, `sellPrice`,
  // `canDissolve`, `dissolve` sur chaque Reactor et Module, comme une entrée
  // d'`equipment.json` (`equipmentScrap`, `chaosScrap` du générateur).
  function chaosEquipmentOf(
    items: Row[],
    optionRows: Row[],
  ): Record<string, unknown> & { prisms: Record<string, { buffId: string }> } {
    const reactors: Record<string, { grade: string; slots: string[] } & SolverScrap> = {};
    const modules: Record<
      string,
      { grade: string; classLimit: string; group: string } & SolverScrap
    > = {};
    const scrapOf = (id: string): SolverScrap => {
      const s = chaosScrap.get(id);
      if (!s) throw new Error(`solver : pièce Chaos ${id} sans vente ni désassemblage calculés`);
      return s;
    };
    for (const it of items) {
      if (it.ItemSubType === 'ITS_EQUIP_CHAOS_REACTOR')
        reactors[it.ID] = {
          grade: it.ItemGrade ?? '',
          slots: splitCsv(it.MainOptionGroupID),
          ...scrapOf(it.ID),
        };
      else if (it.ItemSubType === 'ITS_EQUIP_CHAOS_MODULE')
        modules[it.ID] = {
          grade: it.ItemGrade ?? '',
          classLimit: it.ClassLimit ?? 'CCT_NONE',
          group: it.SpecialOptionGroupID ?? '',
          ...scrapOf(it.ID),
        };
    }
    const wanted = new Set(Object.values(reactors).flatMap((r) => r.slots));
    // Servis sans être dans un `slots` : le rang des lignes des pièces déjà possédées.
    // Un groupe qu'un patch retire du tirage reste en table, dans le même millier
    // d'ids que les groupes tirés, que les Reactors sont seuls à occuper (30000,
    // 30100 et 30200 du Starter 300003, retirés le 22/12/2026).
    const blockOf = (g: string | undefined): number => Math.floor(Number(g) / 1000);
    const blocks = new Set([...wanted].map(blockOf));
    for (const o of optionRows) if (blocks.has(blockOf(o.GroupID))) wanted.add(o.GroupID!);
    const reactorGroups: Record<string, { id: string; grade: number; weight: number }[]> = {};
    for (const o of optionRows)
      if (wanted.has(o.GroupID ?? ''))
        (reactorGroups[o.GroupID ?? ''] ??= []).push({
          id: o.ID,
          grade: Number(o.OptionGrade),
          weight: Number(o.Rate),
        });
    for (const g of wanted)
      if (!reactorGroups[g]?.length) throw new Error(`solver : groupe de Reactor ${g} vide`);
    // Astral Prisms : sous-option d'une pièce Chaos (`SubOptionList`, pièces à
    // durabilité seulement) → objet prisme (`GetGemItemTempletBySubOptionID` :
    // l'option est dans un `SubOptionGroupID` du prisme) → élément
    // (`GetAstralPrismElement`). Niveau du buff (`GetPrismBuffLevel`) = nombre de
    // prismes de CET élément sur la pièce, au moins 1.
    const byGroup = new Map<string, Row[]>();
    for (const o of optionRows)
      (byGroup.get(o.GroupID ?? '') ?? byGroup.set(o.GroupID ?? '', []).get(o.GroupID ?? '')!).push(
        o,
      );
    const prisms: Record<string, { item: string; element: string; buffId: string }> = {};
    for (const it of items) {
      const m = /^ITS_ASTRAL_PRISM_([A-Z]+)$/.exec(it.ItemSubType ?? '');
      if (!m) continue;
      for (const g of splitCsv(it.SubOptionGroupID))
        for (const o of byGroup.get(g) ?? []) {
          if (o.OptionType !== 'IOT_BUFF' || !o.BuffID)
            throw new Error(`solver : option ${o.ID} du prisme ${it.ID} sans buff`);
          if (!buffs[o.BuffID])
            throw new Error(`solver : buff de prisme ${o.BuffID} absent de buffs.json`);
          prisms[o.ID] = { item: it.ID, element: `CET_${m[1]}`, buffId: o.BuffID };
        }
    }
    return { reactors, reactorGroups, modules, prisms };
  }
  const singularityGroups = singularityOptionGroups();
  for (const s of specialOptRows) {
    const initialDesc = textItem.get(s.DescID ?? '') ?? textItem.get(s.SimpleDescID ?? '') ?? null;
    const g = (sets[s.GroupID ?? ''] ??= {
      name: textItem.get(s.NameID ?? '') ?? null,
      desc: initialDesc,
      levels: [],
    });
    g.desc ??= initialDesc;
    const setLevel = Number(s.Level);
    // setLevel 1 = palier 4★ (tiers[0] de la vue equipment), 2 = palier 6★ (tiers[1]).
    const tierView = setsView[s.GroupID ?? '']?.tiers?.[setLevel - 1];
    g.levels.push({
      level: setLevel,
      p2: resolveSetEffectEntry(
        s.OptionType_2P,
        s.StatType_2P,
        s.ApplyingType_2P,
        s.OptionValue_2P,
      ),
      p4: resolveSetEffectEntry(
        s.OptionType_4P,
        s.StatType_4P,
        s.ApplyingType_4P,
        s.OptionValue_4P,
      ),
      p2_desc: setProse(tierView?.['2p']),
      p4_desc: setProse(tierView?.['4p']),
      // Règle d'agrégation par pièce : en-tête de `solver.ts` (outerpedia est la source).
      breakLimitCounts: String(s.BreakLimitCount ?? '')
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean)
        .map(Number),
      ignoreLowSet: bool(s.IgnoreLowSet),
      combatEffects: { p2: setCombatEffects(s, '2P'), p4: setCombatEffects(s, '4P') },
    });
    // Options Singularité (groupes lus de `SingularityEquipEnchantTemplet`) — TOUTES émises ; seules les
    // inconditionnelles BT_STAT_PREMIUM comptent hors combat (combatOnly sinon).
    if (s.OptionType === 'IOT_BUFF' && s.BuffID && singularityGroups.has(s.GroupID ?? '')) {
      const buff = buffByID.get(s.BuffID);
      if (buff && buff.StatType && buff.StatType !== 'ST_NONE') {
        const unconditional =
          buff.Type === 'BT_STAT_PREMIUM' &&
          (!buff.BuffConditionType || buff.BuffConditionType === 'NONE');
        singularityOptions[s.ID] = {
          st: buff.StatType,
          ap: buff.ApplyingType,
          v: Number(buff.Value),
          name: textSkill.get(s.NameID ?? '') ?? null,
          desc: textSkill.get(s.DescID ?? '') ?? null,
          combatOnly: !unconditional,
        };
      }
    }
    // Passif EE à palier de niveau — split des BuffID à VIRGULES (bug Eris :
    // le lookup de la chaîne entière perdait aussi le passif SELF ; 7 EE touchés).
    // Filtre = celui du client (`isStatSheetBuff`), pas de condition ni de durée.
    if (s.BuffID && eeGroupIds.has(s.GroupID ?? '')) {
      for (const bid of String(s.BuffID).split(',')) {
        if (!bid) continue;
        const buff = buffByID.get(bid);
        if (buff && isStatSheetBuff(buff)) {
          (eePassives[s.GroupID ?? ''] ??= []).push({
            levelThreshold: Number(s.Level),
            st: buff.StatType,
            ap: buff.ApplyingType,
            v: Number(buff.Value),
          });
        }
      }
    }
    // Option unique `IOT_STAT` d'un EE (seul cas au 15/10 : 2100078, Fatal, CHD
    // +300 à +10) : le client la verse par `CStatValue.SetItemOptionsValue`
    // (branche `ITS_EQUIP_EXCLUSIVE`) dans `m_nItemOptionValue`, pas en buff.
    // gear-solver range toute entrée d'`ee-passives` dans le canal buff ; pour
    // un `OAT_ADD` les deux canaux s'additionnent au même endroit de
    // `CFormula.CalcFinalStat`, pas pour un `OAT_RATE`.
    if (
      eeGroupIds.has(s.GroupID ?? '') &&
      s.OptionType === 'IOT_STAT' &&
      s.StatType &&
      s.StatType !== 'ST_NONE'
    ) {
      if (s.ApplyingType !== 'OAT_ADD') {
        throw new Error(
          `solver : option unique IOT_STAT ${s.ID} de l'EE ${s.GroupID} en ${s.ApplyingType} — ` +
            `une version installée de gear-solver la lirait dans le canal buff, faux hors ` +
            `OAT_ADD : il faut d'abord un champ qui dise le canal (étape (a) de l'en-tête de solver.ts)`,
        );
      }
      (eePassives[s.GroupID ?? ''] ??= []).push({
        levelThreshold: Number(s.Level),
        st: s.StatType,
        ap: s.ApplyingType,
        v: Number(s.OptionValue),
      });
    }
  }
  return {
    sets,
    singularityOptions,
    chaosModuleOptions: chaosModuleOptionsOf(itemTemplet, specialOptRows),
    chaosEquipment: chaosEquipmentOf(itemTemplet, itemOptionRows),
    eePassives,
  };
}
