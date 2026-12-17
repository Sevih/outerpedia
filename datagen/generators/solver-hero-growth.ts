/**
 * Générateur SOLVER — `hero-growth.json` : ce que coûte la progression d'un héros,
 * pour l'onglet Heroes de gear-solver. Ajout du 17/12/2026, `schema` inchangé.
 *
 * Mêmes lectures que le site (`hero-growth.ts`, `extractor/transcend.ts`), par ids
 * seuls : noms, icônes et grades sont dans `items.json`, les courbes d'XP et
 * d'affinité dans `exp-character.json` et `trust-character.json`.
 *
 *   - `limitBreak` : clé `<star>_<element>`, `star` et `element` tels que les porte
 *     `characters.json` (`3_CET_FIRE`) ;
 *   - `skillUpgrade` : clé `star` de `characters.json`, `level` = niveau ATTEINT
 *     (2 à 5), coût d'UN skill. Un Core Fusion ne s'y lit pas : ses skills montent
 *     ensemble par `fusion[].levels` ;
 *   - `ee` : `level` = niveau atteint (1 à 10) ;
 *   - `transcend` : `overrides[id] ?? byStar[star]`. `pieces` et `gold` = le coût
 *     pour ATTEINDRE `star` (`TransStar`) depuis le cran d'avant ; celui du premier
 *     cran est le prix du RECRUTEMENT par fragments, à ne pas compter pour un héros
 *     possédé. Les crans absents ne sont pas parcourus par le jeu (5, 7 et 8 en 1★
 *     et 2★) ;
 *   - `fusion` : `requiredStar` = `TransStar` exigé de la base, niveau 1 = la
 *     fusion elle-même ;
 *   - `gifts` : tout objet `IT_PRESENT`, points lus où le client les lit
 *     (`ItemEnchantExpTemplet`, `CTempletManager.GetEnchantExpAcquire`). Un cadeau
 *     préféré (`presentType` = `gift` du héros) vaut `points × (1 +
 *     preferredGiftBonus)`, tronqué, cadeau réservé compris : 23021 pour Rhona =
 *     200 × 1,5 = 300, le chiffre de sa description. `characterId` = cadeau réservé
 *     à ce héros (`CharacterLimit`), donnable aussi à son Core Fusion
 *     (`CCharacterData.IsEnableCharacterLimit`). `present_max` n'est le préféré de
 *     personne : 170 000 points, le total du niveau 10, pour un héros réservé ou
 *     pour n'importe lequel (20007, sans `characterId`).
 */
import type { TranscendData } from '../extractor/transcend';
import { slugEnum } from '../lib/enums';
import { num, type Row } from '../lib/tables';
import type { HeroGrowthData, ItemCost } from './hero-growth';

/** Un objet et sa quantité. */
export interface SolverCost {
  id: string;
  count: number;
}

export interface SolverLevelCost {
  level: number;
  gold: number;
  items: SolverCost[];
}

export interface SolverTranscendStep {
  star: number;
  pieces: number;
  gold: number;
}

export interface SolverGift {
  id: string;
  points: number;
  presentType: string;
  characterId?: string;
}

export interface SolverHeroGrowthFile {
  limitBreak: Record<
    string,
    {
      step: number;
      fromLevel: number;
      maxLevel: number;
      itemId: string;
      count: number;
      gold: number;
    }[]
  >;
  skillUpgrade: Record<string, SolverLevelCost[]>;
  ee: SolverLevelCost[];
  transcend: {
    byStar: Record<string, SolverTranscendStep[]>;
    overrides: Record<string, SolverTranscendStep[]>;
  };
  fusion: {
    baseId: string;
    fusionId: string;
    requiredStar: number;
    levels: { level: number; items: SolverCost[] }[];
  }[];
  xpFood: { id: string; xp: number }[];
  gifts: SolverGift[];
  preferredGiftBonus: number;
}

/** `ITS_PRESENT_01` → `present_01`, la clé de `characters.json` › `gift`. */
export function presentTypeOf(itemSubType: string): string {
  return slugEnum(itemSubType);
}

const costs = (list: ItemCost[]): SolverCost[] =>
  list.map((c) => ({ id: c.item.id, count: c.count }));

/** Limit break par `<étoile de base>_<CET_*>`, paliers dans l'ordre. */
export function limitBreakCosts(rows: Row[]): SolverHeroGrowthFile['limitBreak'] {
  const out: SolverHeroGrowthFile['limitBreak'] = {};
  for (const r of rows) {
    const itemId = r.CharBreakPieceRecallItemID;
    const count = num(r.CharBreakPieceQuantity);
    if (!itemId || itemId === '0' || count <= 0)
      throw new Error(`solver : limit break ${r.ID} sans objet ni quantité`);
    // Colonne vide depuis toujours : un second matériau fausserait le coût servi.
    if (num(r.MaterialCount) > 0)
      throw new Error(`solver : limit break ${r.ID} demande aussi l'objet ${r.MaterialID}`);
    (out[`${r.BasicStar}_${r.Element}`] ??= []).push({
      step: num(r.Step),
      fromLevel: num(r.RequireLevel),
      maxLevel: num(r.MaxLevel),
      itemId,
      count,
      gold: num(r.Price),
    });
  }
  for (const list of Object.values(out)) list.sort((a, b) => a.step - b.step);
  return out;
}

/** Cadeaux d'affinité, réservés à un héros compris, par points puis par id. */
export function solverGifts(items: Row[], enchantExp: Row[]): SolverGift[] {
  const points = new Map<string, number>();
  for (const r of enchantExp)
    if (num(r.BasicStar) === 0) points.set(`${r.ItemSubType}|${r.ItemGrade}`, num(r.ExpValue));
  const out: SolverGift[] = [];
  for (const it of items) {
    if (it.ItemType !== 'IT_PRESENT') continue;
    const p = points.get(`${it.ItemSubType}|${it.ItemGrade}`);
    if (!p) {
      throw new Error(
        `solver : cadeau ${it.ID} sans points (${it.ItemSubType}, ${it.ItemGrade}, BasicStar 0)`,
      );
    }
    const reserved = it.CharacterLimit && it.CharacterLimit !== '0' ? it.CharacterLimit : null;
    out.push({
      id: it.ID,
      points: p,
      presentType: presentTypeOf(it.ItemSubType ?? ''),
      ...(reserved ? { characterId: reserved } : {}),
    });
  }
  return out.sort((a, b) => a.points - b.points || Number(a.id) - Number(b.id));
}

export function buildSolverHeroGrowth(inputs: {
  growth: HeroGrowthData;
  transcend: TranscendData;
  maxLevel: Row[];
  items: Row[];
  enchantExp: Row[];
}): SolverHeroGrowthFile {
  const { growth, transcend } = inputs;
  const ladders = (src: TranscendData['byStar']): Record<string, SolverTranscendStep[]> =>
    Object.fromEntries(
      Object.entries(src).map(([key, steps]) => [
        key,
        steps.map((s) => ({ star: s.star, pieces: s.materials, gold: s.price })),
      ]),
    );
  return {
    limitBreak: limitBreakCosts(inputs.maxLevel),
    skillUpgrade: Object.fromEntries(
      Object.entries(growth.skillUpgrade).map(([star, rows]) => [
        star,
        rows.map((r) => ({ level: r.level, gold: r.gold, items: costs(r.manuals) })),
      ]),
    ),
    ee: growth.specialEquip.ee.map((r) => ({
      level: r.level,
      gold: r.gold,
      items: costs(r.materials),
    })),
    transcend: { byStar: ladders(transcend.byStar), overrides: ladders(transcend.overrides) },
    fusion: growth.fusion.map((f) => ({
      baseId: f.baseId,
      fusionId: f.fusionId,
      requiredStar: f.requiredStar,
      levels: f.levels.map((l) => ({ level: l.level, items: costs([l.cost]) })),
    })),
    xpFood: growth.xpFood.map((f) => ({ id: f.id, xp: f.xp })),
    gifts: solverGifts(inputs.items, inputs.enchantExp),
    preferredGiftBonus: growth.preferredGiftBonus,
  };
}
