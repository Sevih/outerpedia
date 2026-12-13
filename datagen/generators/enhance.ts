/**
 * Générateur — RÈGLES D'AMÉLIORATION des équipements (page détail).
 *
 * Tout vient des tables du jeu :
 *   - `ItemEnchantTemplet.UpgradeFactorforOP` : croissance de la main stat par
 *     niveau d'enchant (+0..+10) — base × (1 + 0.4 × niveau) ;
 *   - `ItemBreakLimitTemplet` (déjà extrait dans breakLimits) : +5 % par
 *     palier de breakthrough ;
 *   - `SingularityEquipEnchantTemplet` : ascension Singularity — activation
 *     (+15 % au +10, +3 reforges, +5 niveaux max), pas +11..+15 (facteurs,
 *     coûts, taux de succès, matériaux), reroll ;
 *   - `ItemSpecialOptionTemplet` groupes `AddSpecialOptionGroupID` : options
 *     BONUS débloquées au +15 — un groupe OFFENSIF (armes/amulettes) et un
 *     DÉFENSIF (pièces d'armure). Le GRADE (C/B/A/S/S+), sa COULEUR et la
 *     valeur de chaque palier sont déclarés dans la description du jeu
 *     (`<color=#27D054>C</color> … <color=#0D99DA>20%</color>`) — on les
 *     parse tels quels, zéro barème écrit main.
 */
import { loadTable, num, numf, singleValue, type Row } from '../lib/tables';
import { loadTextIndex, resolveText } from '../lib/text';
import { slugEnum } from '../lib/enums';
import { uniformDict, type LangDict } from '../lib/lang';

export interface AscensionMaterial {
  id: string;
  count: number;
  name: LangDict;
  icon: string;
  /** Grade slug (cadre de rareté de la tuile). */
  grade: string;
  /** Description officielle (tooltip) — absente si le DescID de l'item n'a pas de texte. */
  desc?: LangDict;
}

export interface AscensionStep {
  /** Niveau atteint (+11..+15). */
  to: number;
  /** Facteur de main stat ajouté par ce pas (0.1 / 0.2). */
  factor: number;
  price: number;
  /** Taux de succès en % (SuccessRate / 10000). */
  rate: number;
  materials: AscensionMaterial[];
}

/** Un grade d'un bonus +15 : plage de valeurs + couleur + taux, tels quels du jeu. */
export interface AscensionGrade {
  grade: string;
  /** Couleur hex déclarée par le jeu dans la description du grade. */
  color: string;
  /** Valeur ou plage (« 20% » / « 20%-26% »), format du jeu. */
  range: string;
  /** Variante L/D des effets défensifs par élément (F/W/E dans `range`). */
  rangeAlt?: string;
  /** Poids de tirage du grade au sein de l'effet (% arrondi). */
  rate: number;
}

/** Un bonus +15 : effet nommé + répartition par grades. */
export interface AscensionBonus {
  name: LangDict;
  icon: string;
  /** Chance de tirer CET effet dans le groupe (%, 1 décimale). */
  chance: number;
  grades: AscensionGrade[];
  /** Ligne élémentaire agrégée avec 2 plages (défensif) : libellés des branches. */
  splitLabels?: { primary: string; alt: string };
}

/**
 * Exemple pédagogique d'enhancement (comparaison par rareté du guide gear) :
 * base ATK d'une arme représentative d'un archétype (grade, star). Le +10
 * (× (1 + enhanceFactor × maxEnhance)) se calcule à l'affichage.
 */
export interface EnhanceExample {
  grade: string;
  star: number;
  statKey: string;
  base: number;
}

/**
 * Segments jaunes des sous-stats au TIRAGE (`ItemSubOptionLevelTemplet`) :
 * `Level` 0..3 = 1..4 segments, `MaxCount` = sous-stats au plus à ce niveau
 * par objet. Règle confirmée par sevih (12/12 23:21) : 4/3/3/3 au tirage ;
 * le 4/4/3/3 de certaines récompenses (niveaux fixés par
 * `RewardGroupExpansionTemplet`) n'est pas une règle et reste dans le guide.
 */
export interface SubOptionLevels {
  /** Segments jaunes max d'une sous-stat (niveau le plus haut + 1). */
  maxYellow: number;
  /** Sous-stats qui peuvent atteindre `maxYellow` sur un même objet. */
  maxYellowSubstats: number;
  /** Meilleur tirage possible, en segments, du plus haut au plus bas. */
  randomCap: number[];
}

/**
 * Cœur pur : lignes de `ItemSubOptionLevelTemplet` → `SubOptionLevels`. Par
 * groupe, on remplit les `SubOptionCount` sous-stats du niveau le plus haut
 * vers le bas, chaque niveau tiré (`Rate` > 0) limité à `MaxCount`. Tous les
 * groupes doivent donner le même résultat ; table vide, groupe incomplet ou
 * groupes divergents → lève.
 */
export function subOptionLevelsOf(rows: Row[]): SubOptionLevels {
  if (!rows.length) throw new Error('ItemSubOptionLevelTemplet vide.');
  const groups = new Map<string, Row[]>();
  for (const r of rows) groups.set(r.GroupID ?? '', [...(groups.get(r.GroupID ?? '') ?? []), r]);
  const results = [...groups.entries()].map(([g, levels]) => {
    const slots = singleValue(
      levels.map((r) => num(r.SubOptionCount)),
      `ItemSubOptionLevelTemplet groupe ${g} (SubOptionCount)`,
    );
    const drawn = levels
      .filter((r) => num(r.Rate) > 0)
      .map((r) => ({ level: num(r.Level), max: num(r.MaxCount) }))
      .sort((a, b) => b.level - a.level);
    if (!drawn.length || !(slots > 0))
      throw new Error(`ItemSubOptionLevelTemplet groupe ${g} : aucun niveau tiré.`);
    const cap: number[] = [];
    for (const { level, max } of drawn) {
      for (let i = 0; i < max && cap.length < slots; i++) cap.push(level + 1);
    }
    if (cap.length < slots)
      throw new Error(
        `ItemSubOptionLevelTemplet groupe ${g} : ${cap.length} sous-stats couvertes sur ${slots}.`,
      );
    return {
      maxYellow: drawn[0].level + 1,
      maxYellowSubstats: Math.min(drawn[0].max, slots),
      randomCap: cap,
    };
  });
  const distinct = [...new Set(results.map((r) => JSON.stringify(r)))];
  if (distinct.length !== 1)
    throw new Error(`ItemSubOptionLevelTemplet : groupes divergents (${distinct.join(' | ')}).`);
  return results[0];
}

export interface EnhanceRules {
  /** Croissance par niveau d'enchant (UpgradeFactorforOP). */
  enhanceFactor: number;
  maxEnhance: number;
  /** Bonus par palier de breakthrough (facteurs breakLimits, constants). */
  tierFactor: number;
  /** Archétypes (grade, star) pour illustrer la comparaison d'enhancement. */
  examples: EnhanceExample[];
  /** Segments jaunes des sous-stats au tirage (4/3/3/3 en 1.11.802). */
  subOptionLevels: SubOptionLevels;
  singularity: {
    /** Conditions d'éligibilité (grade slug + étoiles mini). */
    minGrade: string;
    minStar: number;
    /** Activation au +10 : facteur immédiat + reforges/niveaux supplémentaires. */
    activation: { factor: number; price: number; rate: number; materials: AscensionMaterial[] };
    addReforge: number;
    addLevels: number;
    steps: AscensionStep[];
    /** Reroll du bonus +15 (Reload Cartridge) : coût fixe, 100 % de réussite. */
    reroll: { price: number; rate: number; materials: AscensionMaterial[] };
    /** Bonus au +15 par groupe d'équipement (armes/amulettes vs armure). */
    bonuses: { weapon: AscensionBonus[]; armor: AscensionBonus[] };
  };
}

export function buildEnhanceRules(): EnhanceRules {
  const enchant = loadTable('ItemEnchantTemplet').filter(
    (r) => r.ItemSubType === 'ITS_EQUIP_WEAPON',
  );
  const enhanceFactor = numf(enchant[0]?.UpgradeFactorforOP) || 0.4;
  const maxEnhance = Math.max(...enchant.map((r) => num(r.EnchantLevel)));

  const allItems = loadTable('ItemTemplet');
  const items = new Map(allItems.map((r) => [r.ID, r]));
  const textItem = loadTextIndex('TextItem');

  // Comparaison d'enhancement : base ATK d'une arme par archétype (grade, star).
  // Archétypes repris du guide gear : Normal 1★, Épic (rare) 2★, Légendaire
  // (unique) 1★ — le base sort du 1er ATK plat du groupe de main option.
  const optRows = loadTable('ItemOptionTemplet');
  const weaponItems = allItems.filter((r) => r.ItemSubType === 'ITS_EQUIP_WEAPON');
  const exampleOf = (gradeEnum: string, star: number): EnhanceExample | null => {
    const it = weaponItems.find((r) => r.ItemGrade === gradeEnum && num(r.BasicStar) === star);
    if (!it) return null;
    const grp = (it.MainOptionGroupID ?? '').split(',')[0];
    const row = optRows.find(
      (o) => o.GroupID === grp && o.StatType === 'ST_ATK' && o.ApplyingType === 'OAT_ADD',
    );
    if (!row) return null;
    return {
      grade: slugEnum(gradeEnum) || 'normal',
      star,
      statKey: 'ATK',
      base: num(row.OptionValue),
    };
  };
  const examples = (
    [
      exampleOf('IG_NORMAL', 1),
      exampleOf('IG_RARE', 2),
      exampleOf('IG_UNIQUE', 1),
    ] as (EnhanceExample | null)[]
  ).filter((e): e is EnhanceExample => e !== null);
  const materialsOf = (r: Record<string, string>): AscensionMaterial[] => {
    const out: AscensionMaterial[] = [];
    for (const i of [1, 2, 3]) {
      const id = r[`RequireMaterial${i}`];
      const count = num(r[`MaterialCount${i}`]);
      if (!id || id === '0' || !count) continue;
      const it = items.get(id);
      // Description : la clé que le client lit (`ItemTemplet.DescID`), comme le
      // catalogue items.
      const desc = it?.DescID ? resolveText(textItem, it.DescID) : null;
      out.push({
        id,
        count,
        name: it ? resolveText(textItem, it.NameID) : uniformDict(id),
        icon: it?.IconName ?? '',
        grade: slugEnum(it?.ItemGrade) || 'normal',
        ...(desc?.en ? { desc } : {}),
      });
    }
    return out;
  };

  const singAll = loadTable('SingularityEquipEnchantTemplet');
  const sing = singAll.filter((r) => r.ItemSubType === 'ITS_EQUIP_WEAPON');
  const act = sing.find((r) => r.EnchantType === 'SET_ENCHANT');
  const rerollRow = sing.find((r) => r.EnchantType === 'SET_EQUIP_REROLL');
  const stepRows = sing
    .filter((r) => r.EnchantType === 'SET_EQUIP_ENHANCE')
    .sort((a, b) => num(a.NextEnchantLevel) - num(b.NextEnchantLevel));

  // Bonus +15 : chaque ligne du groupe est UN palier (grade + valeur + poids),
  // grade/couleur/valeur déclarés dans la description (`<color=#hex>C</color>
  // … <color=#0D99DA>20%</color>`). On regroupe par NameID puis par grade.
  const textSkill = loadTextIndex('TextSkill');
  const specialRows = loadTable('ItemSpecialOptionTemplet');
  const GRADE_TAG = /<color=#([0-9A-Fa-f]{6,8})>([^<]+)<\/color>/;
  const VALUE_TAG = /<color=#0D99DA>([^<]+)<\/color>/i;
  const bonusesOf = (groupId: string | undefined): AscensionBonus[] => {
    if (!groupId || groupId === '0') return [];
    const rows = specialRows.filter((r) => r.GroupID === groupId);
    const total = rows.reduce((s, r) => s + num(r.Rate), 0);
    type Tier = { grade: string; color: string; value: string; rate: number };
    const byName = new Map<string, { name: LangDict; icon: string; tiers: Tier[] }>();
    for (const r of rows) {
      const descEn = resolveText(textSkill, r.DescID).en;
      const g = GRADE_TAG.exec(descEn);
      const v = VALUE_TAG.exec(descEn);
      // ÉCHEC BRUYANT : la ligne a bien une desc mais le motif valeur n'y est
      // plus — le jeu a probablement changé la couleur du tag (`#0D99DA`).
      // Émettre une plage vide en silence fausserait la page d'amélioration ;
      // on préfère casser le build pour forcer l'adaptation de VALUE_TAG.
      if (descEn && !v) {
        throw new Error(
          `enhance : valeur introuvable dans la desc de ${r.DescID} ` +
            `(« ${descEn.slice(0, 80)} ») — couleur du tag <color=#0D99DA> changée ?`,
        );
      }
      const cur = byName.get(r.NameID) ?? {
        name: resolveText(textSkill, r.NameID),
        icon: r.IconName ?? '',
        tiers: [],
      };
      cur.tiers.push({
        grade: g?.[2].trim() ?? '?',
        color: g ? `#${g[1]}` : '',
        value: v?.[1].trim() ?? '',
        rate: num(r.Rate),
      });
      byName.set(r.NameID, cur);
    }
    type Entry = { nameID: string; bonus: AscensionBonus };
    const entries: Entry[] = [];
    for (const [nameID, b] of byName) {
      const effectTotal = b.tiers.reduce((s, t) => s + t.rate, 0);
      const byGrade = new Map<string, Tier[]>();
      for (const t of b.tiers) {
        const list = byGrade.get(t.grade) ?? [];
        list.push(t);
        byGrade.set(t.grade, list);
      }
      const grades: AscensionGrade[] = [];
      for (const [grade, tiers] of byGrade) {
        const values = tiers.map((t) => t.value).filter(Boolean);
        const range =
          values.length > 1 && values[0] !== values[values.length - 1]
            ? `${values[0]}–${values[values.length - 1]}`
            : (values[0] ?? '');
        grades.push({
          grade,
          color: tiers[0].color,
          range,
          rate: Math.round((tiers.reduce((s, t) => s + t.rate, 0) / effectTotal) * 100),
        });
      }
      entries.push({
        nameID,
        bonus: {
          name: b.name,
          icon: b.icon,
          chance: Math.round((effectTotal / total) * 1000) / 10,
          grades,
        },
      });
    }

    // Agrégation des 5 variantes élémentaires en UNE ligne (présentation gardée) :
    // offensif → plages identiques, libellé « vs <Element> » ; défensif →
    // deux plages distinctes (F/W/E vs L/D) portées par range/rangeAlt.
    const ELEM_OFF = /^UO_SINGULAREQUIP_DMG_TO_(EARTH|WATER|FIRE|LIGHT|DARK)_NAME$/;
    const ELEM_DEF = /^UO_SINGULAREQUIP_DMG_REDUCE_BY_(EARTH|WATER|FIRE|LIGHT|DARK)_NAME$/;
    const PRIMARY = new Set(['EARTH', 'WATER', 'FIRE']);
    const collapse = (
      matches: { el: string; bonus: AscensionBonus }[],
      split: boolean,
    ): AscensionBonus | null => {
      if (!matches.length) return null;
      const rep = matches[0].bonus;
      const name = { ...rep.name, en: rep.name.en.replace(/ vs \w+$/, ' vs <Element>') };
      if (!split) {
        return {
          ...rep,
          name,
          chance: Math.round(matches.reduce((s, m) => s + m.bonus.chance, 0) * 10) / 10,
        };
      }
      const primary = matches.find((m) => PRIMARY.has(m.el))?.bonus ?? rep;
      const alt = matches.find((m) => !PRIMARY.has(m.el))?.bonus;
      const grades = primary.grades.map((g) => ({
        ...g,
        ...(alt ? { rangeAlt: alt.grades.find((x) => x.grade === g.grade)?.range } : {}),
      }));
      return {
        ...primary,
        name,
        chance: Math.round(matches.reduce((s, m) => s + m.bonus.chance, 0) * 10) / 10,
        grades,
        ...(alt ? { splitLabels: { primary: 'F/W/E', alt: 'L/D' } } : {}),
      };
    };
    const out: AscensionBonus[] = [];
    const off: { el: string; bonus: AscensionBonus }[] = [];
    const def: { el: string; bonus: AscensionBonus }[] = [];
    for (const e of entries) {
      const mo = ELEM_OFF.exec(e.nameID);
      const md = ELEM_DEF.exec(e.nameID);
      if (mo) off.push({ el: mo[1], bonus: e.bonus });
      else if (md) def.push({ el: md[1], bonus: e.bonus });
      else out.push(e.bonus);
    }
    for (const c of [collapse(off, false), collapse(def, true)]) if (c) out.push(c);
    return out.sort((a, b) => b.chance - a.chance);
  };
  const groupOf = (subType: string) =>
    singAll.find(
      (r) =>
        r.ItemSubType === subType && r.AddSpecialOptionGroupID && r.AddSpecialOptionGroupID !== '0',
    )?.AddSpecialOptionGroupID;
  const bonuses = {
    weapon: bonusesOf(groupOf('ITS_EQUIP_WEAPON')),
    armor: bonusesOf(groupOf('ITS_EQUIP_HELMET')),
  };

  return {
    enhanceFactor,
    maxEnhance,
    tierFactor: singleValue(
      loadTable('ItemBreakLimitTemplet').flatMap((r) =>
        [r.Factor1, r.Factor2, r.Factor3, r.Factor4].map(numf),
      ),
      'ItemBreakLimitTemplet.Factor1..4',
    ),
    examples,
    subOptionLevels: subOptionLevelsOf(loadTable('ItemSubOptionLevelTemplet')),
    singularity: {
      minGrade: 'unique',
      minStar: 6,
      activation: {
        factor: act ? numf(act.UpgradeFactorforOP) : 0.15,
        price: num(act?.UpgradePrice),
        rate: num(act?.SuccessRate) / 10000,
        materials: act ? materialsOf(act) : [],
      },
      addReforge: num(act?.AddSmeltingCount),
      addLevels: num(act?.AddMaxLevel),
      steps: stepRows.map((r) => ({
        to: maxEnhance + num(r.NextEnchantLevel),
        factor: numf(r.UpgradeFactorforOP),
        price: num(r.UpgradePrice),
        rate: num(r.SuccessRate) / 10000,
        materials: materialsOf(r),
      })),
      reroll: {
        price: num(rerollRow?.UpgradePrice),
        rate: num(rerollRow?.SuccessRate) / 10000,
        materials: rerollRow ? materialsOf(rerollRow) : [],
      },
      bonuses,
    },
  };
}
