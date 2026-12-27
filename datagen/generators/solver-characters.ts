/**
 * SOLVER, partie héros : `characters.json`, et `gear-effects.json` qui lit les mêmes
 * tables de lancement. Le contrat est décrit en tête de `solver.ts`, qui émet ces
 * fichiers.
 */
import {
  buildDamageCharacters,
  type DamageCharacter,
  type DamageTrustLine,
} from '../damage/characters';
import { buffRowAtLevel } from '../lib/buff';
import { eeScalings } from '../lib/ee-scaling';
import { ownIdentity } from '../lib/character-forms';
import { buildEffectGlossary } from '../lib/effects';
import {
  kitScaling,
  loadKitScalingTables,
  type KitBonus,
  type ScalingSkill,
} from '../lib/kit-scaling';
import { STAT_KEYS } from '../lib/stat-keys';
import { loadTable, splitCsv, type Row } from '../lib/tables';
import { teamPassiveReader } from '../lib/team-passives';
import { bestSkillOf, skillMaxFactor } from './solver-best-skill';
import { DOT_BOOST, dotsOf, eeDotBoosts, eeMarksByHero, kitDotBoosts } from './solver-dots';
import { effectNamer } from './solver-effect-name';
import { buildGearEffects } from './solver-gear-effects';
import { presentTypeOf } from './solver-hero-growth';
import type { CharacterIngredients } from './solver-ingredients';
import { ADVANTAGE, advantageOf, LAUNCH_DMG, ownDebuffsOf } from './solver-launch-dmg';
import { eePens, kitPenOf, SLOT_OF, type KitTiers, type LaunchHero } from './solver-launch-pen';
import { rotationOf } from './solver-rotation';

/** Ligne de `trust-buffs.json`. */
interface TrustBuffRow {
  stat: string;
  apply: string;
  value: number;
}

/** `characters.json` › `trust`. */
interface HeroTrust {
  stat: string;
  steps: [level: number, flat: number][];
}

/** Tables et résultats de `buildSolver` dont cette partie a besoin. */
export interface SolverCharactersInputs {
  itemTemplet: Row[];
  /** `ItemSpecialOptionTemplet`. */
  specialOptRows: Row[];
  characterTemplet: Row[];
  /** `CharacterSkillLevelTemplet`. */
  skillLevels: Row[];
  fusionTemplet: Row[];
  /** Par id de héros (`computeCharacterIngredients`). */
  ingredients: Record<string, CharacterIngredients>;
  /** Lignes de `BuffTemplet` par `BuffID`, niveaux croissants. */
  buffLevelsByID: Map<string, Row[]>;
  /** `trust-buffs.json`. */
  trustBuffs: ({ buffId: string } & Partial<TrustBuffRow>)[];
  textChar: Map<string, string | null>;
  /** Héros dont le jeu affiche le surnom. */
  showNickName: ReadonlySet<string>;
}

export function buildSolverCharacters({
  itemTemplet,
  specialOptRows,
  characterTemplet,
  skillLevels,
  fusionTemplet,
  ingredients,
  buffLevelsByID,
  trustBuffs,
  textChar,
  showNickName,
}: SolverCharactersInputs) {
  // ---- characters (+ dmgStat/dmgSec/noCrit re-dérivés des tables BRUTES) ----
  // L'ancien monde lisait `public/damage-calc/buffs/{id}.json` (dérivé,
  // disparu). Équivalences brutes, calibrées sur la référence gear-solver :
  //   - dmgStat : BT_SWAP_STAT_ATTACK (ST_DEF/ST_HP) sur un skill du kit ;
  //   - dmgSec  : BT_DMG_OWNER_STAT, ratio = Value/1000 (> 0), plus haut par stat ;
  //     kitDmgSec = les mêmes buffs, une entrée chacun ;
  //   - noCrit  : ST_CRITICAL_RATE ≤ −1000 sur ME — le jeu l'encode en buff
  //     `_passive` réappliqué à CHAQUE SKILL_START (Turn=1), donc toujours
  //     actif en pratique (Rhona, K.Tamamo, G.Nella).
  const skillRowsBySkillId = new Map<string, Row[]>();
  for (const r of skillLevels) {
    const arr = skillRowsBySkillId.get(r.SkillID ?? '') ?? [];
    arr.push(r);
    skillRowsBySkillId.set(r.SkillID ?? '', arr);
  }
  const SCALING_STAT_TO_KEY: Record<string, string> = {
    ST_ATK: 'atk',
    ST_DEF: 'def',
    ST_HP: 'hp',
    ST_SPEED: 'spd',
    ST_BUFF_CHANCE: 'eff',
    ST_CRITICAL_RATE: 'crc',
  };
  // dmgStat/dmgSec : la règle vit dans lib/kit-scaling.ts, PARTAGÉE avec
  // damage-scaling (kit principal, buffs posés sur soi) ; ici on ne fait que
  // projeter dans les clés du contrat — une stat hors de SCALING_STAT_TO_KEY
  // n'a pas de clé chez gear-solver, elle tombe. kitScaling lit aussi les
  // FORMES de combat (Demiurge Saeran). noCrit, lui, se cherche sur TOUS les
  // Skill_* (le `_passive` de Rhona vit hors S1-S3), de la ligne de base
  // seulement : les formes n'y sont pas lues.
  const kitTables = loadKitScalingTables();
  // eeDmgSec : même projection, pour les stats que l'EE PORTÉ convertit en
  // dégâts. Une stat sans clé jette : la taire cacherait un scaling au solveur.
  const eeScalingOf = eeScalings({
    items: itemTemplet,
    options: specialOptRows,
    buffs: kitTables.buffs,
    groups: kitTables.groups,
  });
  const eeDmgSecOf = (id: string) =>
    eeScalingOf.get(id)?.map(({ stat, ...rest }) => {
      const key = SCALING_STAT_TO_KEY[stat];
      if (!key) throw new Error(`solver : EE de ${id}, stat de dégâts sans clé (${stat})`);
      return { stat: key, ...rest };
    });
  // teamPassives : cf. lib/team-passives.ts. Un passif de Core Fusion suit le
  // niveau de FUSION, dont `Skill_23_Level` donne le niveau du passif.
  const teamPassivesOf = teamPassiveReader({
    levelsBySkill: kitTables.levelsBySkill,
    buffs: kitTables.buffs,
    groups: kitTables.groups,
    items: itemTemplet,
    options: specialOptRows,
  });
  const fusionLevels = loadTable('CharacterFusionLevelTemplet');
  function firstOf(values: number[], what: string): number {
    if (!values.length) throw new Error(`solver : ${what} sans palier connu`);
    return Math.min(...values);
  }
  function kitTiersOf(id: string): KitTiers {
    const group = fusionTemplet.find((r) => r.ChangeCharID === id)?.FusionGroupID;
    return {
      stars: (level) => firstOf(starsOfSkill8(id, level), `${id} Skill_8 niveau ${level}`),
      fusion: (level) =>
        firstOf(
          fusionLevels
            .filter((r) => r.FusionGroupID === group && Number(r.Skill_23_Level) >= level)
            .map((r) => Number(r.FusionLevel)),
          `${id} Skill_23 niveau ${level}`,
        ),
    };
  }
  function teamPassivesField(c: Row, tiers = kitTiersOf(c.ID)) {
    return teamPassivesOf(c, tiers.stars, tiers.fusion);
  }
  const ALL_SKILL_COLS = Array.from({ length: 23 }, (_, i) => `Skill_${i + 1}`);
  // Palier de transcendance (clé de `transcendByStar`) qui débloque un niveau de
  // Skill_8. Un buff conditionné au niveau d'un AUTRE skill jette : le contrat
  // n'a pas de champ pour le dire (aucun cas au 20/12/2026).
  function starsOfSkill8(id: string, level: number): number[] {
    return Object.entries(ingredients[id]?.transcendByStar ?? {})
      .filter(([, t]) => t.skillLevel >= level)
      .map(([star]) => Number(star));
  }
  function minStarsOf(id: string, from: NonNullable<KitBonus['from']>): number {
    const stars = from.col === 'Skill_8' ? starsOfSkill8(id, from.level) : [];
    if (!stars.length)
      throw new Error(
        `solver : kitDmgSec de ${id} actif au niveau ${from.level} de ${from.col}, sans palier connu`,
      );
    return Math.min(...stars);
  }
  /** `heroId` : le héros dont on lit les paliers (celui de base, pour une forme de combat). */
  function deriveDmgScaling(
    c: Row,
    heroId = c.ID,
  ): {
    dmgStat?: string;
    dmgSec?: { stat: string; ratio: number }[];
    kitDmgSec?: { stat: string; ratio: number; skills?: ScalingSkill[]; minStars?: number }[];
    noCrit?: boolean;
  } {
    const scaling = kitScaling(c, kitTables);
    const swapKey = SCALING_STAT_TO_KEY[scaling.attackStat ?? ''];
    const dmgStat = swapKey === 'def' || swapKey === 'hp' ? swapKey : null;
    const kitDmgSec = scaling.bonus.flatMap(({ stat, ratio, skills, from }) => {
      const key = SCALING_STAT_TO_KEY[stat];
      if (!key) return [];
      const minStars = from && minStarsOf(heroId, from);
      return [
        { stat: key, ratio, ...(skills ? { skills } : {}), ...(minStars ? { minStars } : {}) },
      ];
    });
    const topRatio = new Map<string, number>();
    for (const { stat, ratio } of kitDmgSec)
      topRatio.set(stat, Math.max(topRatio.get(stat) ?? 0, ratio));
    const dmgSec = [...topRatio].map(([stat, ratio]) => ({ stat, ratio }));
    let noCrit = false;
    const forEachBuff = (cols: string[], fn: (b: Row) => void): void => {
      for (const col of cols) {
        const sid = c[col];
        if (!sid) continue;
        const seen = new Set<string>();
        for (const row of skillRowsBySkillId.get(String(sid)) ?? []) {
          for (const bid of String(row.BuffID ?? '').split(',')) {
            if (!bid || seen.has(bid)) continue;
            seen.add(bid);
            for (const b of buffLevelsByID.get(bid) ?? []) {
              if (b.TargetType !== 'ME') continue;
              fn(b);
            }
          }
        }
      }
    };
    forEachBuff(ALL_SKILL_COLS, (b) => {
      if (b.StatType === 'ST_CRITICAL_RATE' && Number(b.Value) <= -1000) noCrit = true;
    });
    return {
      ...(dmgStat ? { dmgStat } : {}),
      ...(dmgSec.length ? { dmgSec, kitDmgSec } : {}),
      ...(noCrit ? { noCrit: true } : {}),
    };
  }

  // ---- bestSkill : « meilleur hit » (S1/S2/S3 + bursts, niveau max) ----
  // Kit offensif de l'extracteur damage (mêmes tables, même build — pas de
  // lecture d'un artefact committé potentiellement périmé) ; la sélection
  // vit dans solver-best-skill.ts. Un perso sans donnée est SIGNALÉ, jamais
  // comblé ici : c'est gear-solver qui replie (1000 ‰) et l'affiche.
  const damage = buildDamageCharacters();
  const withoutBestSkill: string[] = [];
  // kitPen / eePen : PEN posée au lancement, cf. solver-launch-pen.ts.
  const effects = buildEffectGlossary();
  const tooltipGroups = new Map(
    loadTable('ToolTipGroupTemplet').map((g) => [g.ID, splitCsv(g.ToolTipMember)]),
  );
  const penTables = {
    buffs: kitTables.buffs,
    groups: kitTables.groups,
    effectName: effectNamer(effects, tooltipGroups),
    tooltipGroups,
  };
  // ---- gear-effects : effets uniques d'armes et d'accessoires (ajout 20/12/2026) ----
  const gearEffects = buildGearEffects(itemTemplet, specialOptRows, penTables);
  // trust : une seule stat par perso, en plat (`trust-buffs.json`).
  const trustBuffById = new Map(trustBuffs.map((b) => [b.buffId, b as TrustBuffRow]));
  const trustOf = (id: string, lines: DamageTrustLine[]): HeroTrust => {
    const rows = lines.map((l) => ({ level: l.level, buff: trustBuffById.get(l.buffId) }));
    const st = rows[0].buff?.stat;
    const stat = STAT_KEYS[st ?? '']?.OAT_ADD;
    const steps = rows.map(({ level, buff }): [number, number] => {
      if (!stat || buff?.stat !== st || buff?.apply !== 'OAT_ADD')
        throw new Error(`solver : affinité de ${id}, palier ${level} non prévu`);
      return [level, buff.value];
    });
    return { stat, steps };
  };
  const giftInfusionOf = (buffId: string): number => {
    const b = buffRowAtLevel(kitTables.buffs, buffId, 1);
    if (b?.StatType !== 'ST_DMG_BOOST' || b.ApplyingType !== 'OAT_ADD' || b.TargetType !== 'ME')
      throw new Error(`solver : Gift Infusion ${buffId} non prévue`);
    return Number(b.Value);
  };
  const eePenOf = eePens(itemTemplet, specialOptRows, (id) => damage.characters[id], penTables);
  // kitDmg / eeDmg : bonus de dégâts propres, même mécanique, cf. solver-launch-dmg.ts.
  const eeDmgOf = eePens(
    itemTemplet,
    specialOptRows,
    (id) => damage.characters[id],
    penTables,
    LAUNCH_DMG,
  );

  if (eePens(itemTemplet, specialOptRows, (id) => damage.characters[id], penTables, ADVANTAGE).size)
    throw new Error('solver : un EE force l’avantage d’élément, champ eeAdvantage à servir');

  // dots / dotBoost : DoT posés par le kit et leurs renforts, cf. solver-dots.ts.
  const eeMarks = eeMarksByHero(itemTemplet, specialOptRows, penTables.buffs);
  const eeBoostOf = eePens(
    itemTemplet,
    specialOptRows,
    (id) => damage.characters[id],
    penTables,
    DOT_BOOST,
  );
  // `kit` : celui du héros ou de sa forme ; l'EE et les paliers restent ceux du héros.
  const dotFields = (id: string, kit: LaunchHero & Pick<DamageCharacter, 'skills'>) => {
    const dots = dotsOf(kit, damage.skills, penTables, eeMarks.get(id));
    const dotBoost = [
      ...kitDotBoosts(kit, damage.skills, kitTiersOf(id), penTables),
      ...eeDotBoosts(eeBoostOf.get(id) ?? [], penTables),
    ];
    return {
      ...(Object.keys(dots).length ? { dots } : {}),
      ...(dotBoost.length ? { dotBoost } : {}),
    };
  };

  // Étoile de base d'un Core Fusion : celle de son ORIGINE — le client y lit
  // transcendance et limit break (`transcendByStar` suit la même règle).
  const templetById = new Map(characterTemplet.map((r) => [r.ID, r]));
  const originOf = new Map(fusionTemplet.map((r) => [r.ChangeCharID, r.CharacterID]));

  // Cadeau préféré : le client lit `TrustTemplet` à l'id du perso, fusionné compris.
  const trustById = new Map(loadTable('TrustTemplet').map((r) => [r.ID, r]));

  // form : le kit d'une transformation en combat. Stats, élément, classe, affinité
  // et EE restent ceux du héros de base, et le jeu ne lui donne pas de nom propre.
  const formOf = (id: string) => {
    const [form, other] = Object.values(damage.forms).filter((f) => f.baseId === id);
    if (!form) return undefined;
    if (other) throw new Error(`solver : ${id} a plusieurs formes de combat`);
    const row = templetById.get(form.id);
    if (!row) throw new Error(`solver : forme ${form.id} sans ligne de table`);
    const tiers = kitTiersOf(id);
    const team = (c: Row) => JSON.stringify(teamPassivesField(c, tiers));
    if (team(row) !== team(templetById.get(id)!))
      throw new Error(`solver : ${form.id}, passifs d'équipe différents de ceux de ${id}`);
    const kitPen = kitPenOf(form, damage.skills, tiers, penTables);
    const kitDmg = kitPenOf(form, damage.skills, tiers, penTables, LAUNCH_DMG);
    const advantage = advantageOf(kitPenOf(form, damage.skills, tiers, penTables, ADVANTAGE));
    const bestSkill = bestSkillOf(form, damage.skills);
    const rotation = rotationOf(form, damage.skills);
    const ownDebuffs = ownDebuffsOf(form, damage.skills, penTables.buffs);
    return {
      id: form.id,
      ...deriveDmgScaling(row, id),
      ...(kitPen.length ? { kitPen } : {}),
      ...(kitDmg.length ? { kitDmg } : {}),
      ...(Object.keys(ownDebuffs).length ? { ownDebuffs } : {}),
      ...(advantage.length ? { advantage } : {}),
      ...(bestSkill ? { bestSkill } : {}),
      ...(rotation ? { rotation } : {}),
      attackRange: attackRangeOf(form),
      ...dotFields(id, form),
    };
  };

  // attackRange : portée de chaque attaque qui fait des dégâts, hors bascule sous condition.
  const attackRangeOf = (char: Pick<DamageCharacter, 'skills'>) =>
    Object.fromEntries(
      char.skills.flatMap(({ id }) => {
        const sk = damage.skills[id];
        const slot = sk && SLOT_OF[sk.type];
        return slot && skillMaxFactor(sk) ? [[slot, sk.rangeType]] : [];
      }),
    );

  const characters: Record<string, unknown> = {};
  const unreleased: string[] = [];
  for (const c of characterTemplet) {
    if (c.Type !== 'CT_PC') continue;
    if (!ownIdentity(c)) continue;
    // Un CT_PC sans nom localisable est un perso PAS ENCORE SORTI, présent
    // dans les tables en avance de phase (constat 22/09/2026 : 2400015 dans
    // les tables 1.11.301 sans entrée TextCharacter) : gear-solver ne peut
    // rien afficher d'une ligne sans nom, et elle n'a pas de bestSkill (le
    // roster damage ne connaît que l'intégré). Émis à sa sortie, comme le wiki.
    if (!textChar.has(c.NameID ?? '')) {
      unreleased.push(c.ID);
      continue;
    }
    const ing: CharacterIngredients | undefined = ingredients[c.ID];
    const nickname = showNickName.has(c.ID) ? (textChar.get(c.NickNameID ?? '') ?? null) : null;
    const dmgChar = damage.characters[c.ID];
    const bestSkill = dmgChar ? bestSkillOf(dmgChar, damage.skills) : undefined;
    const rotation = dmgChar ? rotationOf(dmgChar, damage.skills) : undefined;
    if (!bestSkill) withoutBestSkill.push(c.ID);
    const eeDmgSec = eeDmgSecOf(c.ID);
    const teamPassives = teamPassivesField(c);
    const tiers = kitTiersOf(c.ID);
    const kitPen = dmgChar ? kitPenOf(dmgChar, damage.skills, tiers, penTables) : [];
    const kitDmg = dmgChar ? kitPenOf(dmgChar, damage.skills, tiers, penTables, LAUNCH_DMG) : [];
    const eeDmg = eeDmgOf.get(c.ID);
    const ownDebuffs = dmgChar ? ownDebuffsOf(dmgChar, damage.skills, penTables.buffs) : {};
    const advantage = dmgChar
      ? advantageOf(kitPenOf(dmgChar, damage.skills, tiers, penTables, ADVANTAGE))
      : [];
    const eePen = eePenOf.get(c.ID);
    const giftInfusion = dmgChar?.dailyGiftBuffId && giftInfusionOf(dmgChar.dailyGiftBuffId);
    const trust = dmgChar?.trust && trustOf(c.ID, dmgChar.trust);
    const form = formOf(c.ID);
    const liked = trustById.get(c.ID)?.PresentTypeLike;
    characters[c.ID] = {
      name: textChar.get(c.NameID ?? '') ?? null,
      nickname,
      cls: c.Class ?? null,
      element: c.Element ?? null,
      star: Number((templetById.get(originOf.get(c.ID) ?? '') ?? c).BasicStar) || null,
      ingredients: ing ?? null,
      recommendSetId:
        c.RecommandSetOptionID && c.RecommandSetOptionID !== '0' ? c.RecommandSetOptionID : null,
      ...(liked ? { gift: presentTypeOf(liked) } : {}),
      ...deriveDmgScaling(c),
      ...(eeDmgSec ? { eeDmgSec } : {}),
      ...(teamPassives.length ? { teamPassives } : {}),
      ...(kitPen.length ? { kitPen } : {}),
      ...(eePen ? { eePen } : {}),
      ...(kitDmg.length ? { kitDmg } : {}),
      ...(eeDmg ? { eeDmg } : {}),
      ...(Object.keys(ownDebuffs).length ? { ownDebuffs } : {}),
      ...(advantage.length ? { advantage } : {}),
      ...(trust ? { trust } : {}),
      ...(giftInfusion ? { giftInfusion } : {}),
      ...(bestSkill ? { bestSkill } : {}),
      ...(rotation ? { rotation } : {}),
      ...(dmgChar ? { attackRange: attackRangeOf(dmgChar) } : {}),
      ...(dmgChar ? dotFields(c.ID, dmgChar) : {}),
      ...(form ? { form } : {}),
    };
  }
  if (unreleased.length) {
    console.warn(
      `⚠ solver : ${unreleased.length} CT_PC sans nom TextCharacter (pas encore sortis), ` +
        `écartés : ${unreleased.join(', ')}`,
    );
  }
  if (withoutBestSkill.length) {
    console.warn(
      `⚠ solver : ${withoutBestSkill.length} perso(s) sans bestSkill (absents de l'extracteur ` +
        `damage ou kit sans dégâts en S1/S2/S3) : ${withoutBestSkill.join(', ')}`,
    );
  }
  return { gearEffects, characters };
}
