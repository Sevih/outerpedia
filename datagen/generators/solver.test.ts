/**
 * Invariants du générateur SOLVER sur `data/generated/solver/` committé — le
 * CONTRAT de l'app desktop gear-solver, qui télécharge ces fichiers tels quels.
 * Deux choses à ne jamais casser :
 *
 *   1. FORME : enums moteur BRUTS (`ST_*`, `OAT_*`, `CCT_*`), textes EN en
 *      string simple (pas de LangDict), slots `weapon…boots/exclusive/ooparts`.
 *      Aucun slug wiki — l'app parse ces valeurs, un slug la casserait.
 *   2. COHÉRENCE : les renvois inter-fichiers résolvent (gem → option, EE
 *      passive → groupe d'item, expCurves complets), et `version.json` porte
 *      `{schema, resVersion, hash, builtAt}` : `schema` = `SOLVER_SCHEMA`,
 *      `resVersion` = celle de `game-version.json`, `hash` une clé
 *      d'invalidation valide (12 hexa).
 *   3. CLÉS : `CONTRACT_SHAPE` décrit chaque fichier émis (clés obligatoires et
 *      facultatives d'une entrée et des blocs imbriqués connus) ; un fichier ou
 *      une clé en plus ou en moins casse le test. Règle (en-tête de `solver.ts`) :
 *      un AJOUT se déclare dans `CONTRACT_SHAPE`, `schema` inchangé ; un retrait,
 *      un renommage ou un changement de sens monte `SOLVER_SCHEMA` et attend
 *      qu'une version de gear-solver qui le lit soit publiée — (a) → (b) → (c).
 *   4. VOCABULAIRE (L6) : `stat-keys.json` = la table `ST_*` / `OAT_*` → clé du
 *      contrat de `datagen/lib/stat-keys.ts` ; toute paire des fichiers
 *      committés y a sa ligne (la garde de `buildSolver`, rejouée), et
 *      `percent` suit `formatStatValue`.
 *
 * Tourne SANS `.gamedata` (contrainte CI) : rien n'appelle `buildSolver()`.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import charactersData from '../../data/generated/solver/characters.json';
import eePassivesData from '../../data/generated/solver/ee-passives.json';
import equipmentPassivesData from '../../data/generated/solver/equipment-passives.json';
import enhanceData from '../../data/generated/solver/enhance.json';
import equipmentData from '../../data/generated/solver/equipment.json';
import expCharacterData from '../../data/generated/solver/exp-character.json';
import gemsData from '../../data/generated/solver/gems.json';
import optionsData from '../../data/generated/solver/options.json';
import setsData from '../../data/generated/solver/sets.json';
import subTicksData from '../../data/generated/solver/sub-ticks.json';
import statKeysData from '../../data/generated/solver/stat-keys.json';
import trustCharacterData from '../../data/generated/solver/trust-character.json';
import versionData from '../../data/generated/solver/version.json';
import heroGrowthData from '../../data/generated/hero-growth.json';
import gameVersionData from '../../data/generated/game-version.json';
import buffsData from '../../data/generated/solver/buffs.json';
import poolsData from '../../data/generated/equipment/pools.json';
import progressionData from '../../data/generated/solver/progression.json';
import { singleValue, type Row } from '../lib/tables';
import { missingStatKeys, statKeysFile } from '../lib/stat-keys';
import { formatStatValue, statSlug } from '../lib/stats';
import { moduleOptionGradeOf } from './chaos-equipment';
import {
  evoUnlockLevels,
  gemSlotRules,
  reforgeBudgets,
  dissolveOf,
  enchantCostRateOf,
  equipmentScrap,
  reforgeMaxTicks,
  SOLVER_SCHEMA,
  solverItems,
  type SolverScrap,
} from './solver';
import { rewardTables } from './solver-rewards';

const characters = charactersData as Record<
  string,
  {
    name: string | null;
    cls: string | null;
    star: number | null;
    ingredients: unknown;
    bestSkill?: { slot: string; burst?: number; factor: number; unresolvedHits?: true };
    rotation?: {
      factorPerTurn: number;
      cycle: number;
      uses: Record<'S1' | 'S2' | 'S3', number>;
      factors?: Record<'S1' | 'S2' | 'S3', number>;
      approx?: true;
    };
  }
>;
const equipment = equipmentData as Record<
  string,
  {
    slot: string;
    grade: string | null;
    star: number | null;
    classLimit: string | null;
    name: unknown;
    enchantCostRate?: number;
  }
>;
const options = optionsData as Record<
  string,
  { st?: string; ap?: string; v?: number; f?: number; max?: number; buffId?: string }
>;
const gems = gemsData as Record<
  string,
  { type: string; level: number; st: string; ap: string; v: number }
>;
const enhance = enhanceData as {
  enhanceFactor: number;
  maxEnhanceLevel: number;
  singularity: { activation: number; steps: number[] };
  expCurves: Record<string, number[]>;
  gemSlots: {
    baseByGrade: Record<string, number>;
    unlocks: Record<string, { enhanceLevel: number; slots: number }[]>;
  };
  reforge: { maxTicksPerSub: number; countByStar: Record<string, number>; ascendedBonus: number };
};
type StatEntry = { st: string; ap?: string; v: number };
type CombatEffect = {
  buffId: string;
  type: string;
  st?: string;
  ap?: string;
  v?: number;
  target: string;
  cond?: string;
};
const sets = setsData as Record<
  string,
  {
    name: string | null;
    levels: {
      level: number;
      p2: StatEntry | null;
      p4: StatEntry | null;
      p2_desc: string | null;
      p4_desc: string | null;
      breakLimitCounts: number[];
      ignoreLowSet: boolean;
      combatEffects: { p2: CombatEffect[] | null; p4: CombatEffect[] | null };
    }[];
  }
>;
const eePassives = eePassivesData as Record<
  string,
  { levelThreshold: number; st?: string; ap?: string; v: number }[]
>;
const equipmentPassives = equipmentPassivesData as Record<
  string,
  { name: string | null; textByTier: string[]; statsByTier?: StatEntry[][] }
>;
const heroGrowth = heroGrowthData as { xpCurve: number[]; affinityCurve: number[] };

const SLOTS = new Set([
  'weapon',
  'helmet',
  'armor',
  'gloves',
  'boots',
  'accessory',
  'exclusive',
  'ooparts',
]);

describe('solver — contrat de FORME (enums bruts, EN simple)', () => {
  it('equipment : slots du contrat, grades bruts, classLimit CCT_* ou null', () => {
    const bad: string[] = [];
    for (const [id, e] of Object.entries(equipment)) {
      if (!SLOTS.has(e.slot)) bad.push(`${id} slot ${e.slot}`);
      if (e.grade && !['normal', 'magic', 'rare', 'unique'].includes(e.grade))
        bad.push(`${id} grade ${e.grade}`);
      if (e.classLimit && !e.classLimit.startsWith('CCT_'))
        bad.push(`${id} classLimit ${e.classLimit}`);
      if (e.name !== null && typeof e.name !== 'string')
        bad.push(`${id} name non-string (LangDict ?)`);
    }
    expect(bad).toEqual([]);
  });

  it('characters : name EN string simple, cls CCT_*, ingredients présents', () => {
    const bad: string[] = [];
    for (const [id, c] of Object.entries(characters)) {
      if (c.name !== null && typeof c.name !== 'string') bad.push(`${id} name non-string`);
      if (c.cls && !c.cls.startsWith('CCT_')) bad.push(`${id} cls ${c.cls}`);
      if (!c.ingredients) bad.push(`${id} sans ingredients`);
    }
    expect(bad).toEqual([]);
    expect(Object.keys(characters).length).toBeGreaterThanOrEqual(121);
  });

  it('options : IOT_STAT porte st ST_* + ap OAT_*, IOT_BUFF porte buffId', () => {
    const bad: string[] = [];
    for (const [id, o] of Object.entries(options)) {
      if (o.buffId) continue;
      if (!o.st?.startsWith('ST_')) bad.push(`${id} st ${o.st}`);
      else if (o.ap && !o.ap.startsWith('OAT_')) bad.push(`${id} ap ${o.ap}`);
    }
    expect(bad).toEqual([]);
  });
});

describe('solver — cohérence inter-fichiers', () => {
  it('gems : une grille complète stats × niveaux, chacune alignée sur son option', () => {
    // 9 stats × 6 niveaux = 54 au 2026-07-16 : la grille est la règle, pas
    // ses dimensions.
    const all = Object.values(gems);
    const maxLevel = Math.max(...all.map((g) => g.level));
    const stats = new Set(all.map((g) => g.st));
    expect(all.length).toBeGreaterThan(0);
    expect(all).toHaveLength(stats.size * maxLevel);
    const cells = new Set(all.map((g) => `${g.st}|${g.level}`));
    expect(cells.size).toBe(all.length);
    for (const [id, g] of Object.entries(gems)) {
      const opt = options[id];
      expect(opt?.st, id).toBe(g.st);
      expect(opt?.v, id).toBe(g.v);
      expect(g.level).toBeGreaterThanOrEqual(1);
    }
  });

  it('enhance : courbes d’XP complètes (un cran par niveau, +0 compris, cumulées croissantes), 5 pas de Singularité', () => {
    // +10 max au 2026-07-16 : la courbe doit couvrir le max de la table, quel qu'il soit.
    expect(enhance.maxEnhanceLevel).toBeGreaterThan(0);
    expect(enhance.singularity.steps.length).toBeGreaterThanOrEqual(5);
    for (const [key, curve] of Object.entries(enhance.expCurves)) {
      expect(curve, key).toHaveLength(enhance.maxEnhanceLevel + 1);
      for (let i = 1; i < curve.length; i++)
        expect(curve[i], `${key}[${i}]`).toBeGreaterThanOrEqual(curve[i - 1]);
    }
  });

  it('ee-passives : chaque groupe est l’UO d’un item exclusive, seuils 1 ou 10', () => {
    const eeGroups = new Set(
      Object.values(equipment)
        .filter((e) => e.slot === 'exclusive')
        .flatMap((e) => String((e as { setId?: string }).setId ?? '').split(','))
        .filter(Boolean),
    );
    for (const [gid, tiers] of Object.entries(eePassives)) {
      expect(eeGroups.has(gid), `groupe ${gid}`).toBe(true);
      for (const t of tiers)
        expect([1, 10], `${gid} seuil ${t.levelThreshold}`).toContain(t.levelThreshold);
    }
  });

  it('sets : prose p2/p4 présente sur les paliers à bonus (les levels existent ×2 max)', () => {
    // Les sets d'ARMURE portent 2 paliers (4★/6★) avec prose ; les groupes
    // d'options uniques (armes/EE) coexistent dans la table avec levels sans prose.
    const armorSets = Object.entries(sets).filter(([, s]) =>
      s.levels.some((l) => l.p2_desc || l.p4_desc),
    );
    expect(armorSets.length).toBeGreaterThanOrEqual(20);
    for (const [id, s] of armorSets) {
      for (const l of s.levels) expect([1, 2], `${id} level ${l.level}`).toContain(l.level);
    }
  });

  it('courbes : exp-character et trust croissants, mêmes crans que la fiche hero-growth', () => {
    // 121 et 101 crans au 2026-07-16 (index 0 = sentinelle) : la longueur suit
    // le niveau max et l'affinité max du jeu ; la règle est la parité avec la
    // même table lue par hero-growth.json, décalée d'un cran.
    const exp = expCharacterData as number[];
    for (let i = 2; i < exp.length; i++) expect(exp[i], `lv${i}`).toBeGreaterThan(exp[i - 1]);
    expect(exp.slice(1)).toEqual(heroGrowth.xpCurve);
    const trust = trustCharacterData as number[];
    expect(trust.slice(1)).toEqual(heroGrowth.affinityCurve);
    expect(trust.at(-1)).toBe(Math.max(...trust));
  });

  it('sub-ticks : paliers 5★ et 6★, chacun avec les 6 duals ATK/DEF/HP flat+%', () => {
    const st = subTicksData as Record<string, Record<string, { step: number; percent: boolean }>>;
    for (const star of ['5', '6']) {
      const row = st[star];
      expect(Object.keys(row ?? {}).sort()).toEqual([
        'atk',
        'atkPct',
        'def',
        'defPct',
        'hp',
        'hpPct',
      ]);
      expect(row.atkPct.percent).toBe(true);
      expect(row.atk.percent).toBe(false);
    }
  });

  it('version : schema + resVersion + hash 12 hexa + builtAt ISO — la clé d’invalidation de cache de l’app', () => {
    const v = versionData as { schema: number; resVersion: string; hash: string; builtAt: string };
    expect(Object.keys(v)).toEqual(['schema', 'resVersion', 'hash', 'builtAt']);
    expect(Number.isInteger(v.schema) && v.schema >= 1).toBe(true);
    expect(v.schema).toBe(SOLVER_SCHEMA);
    expect(v.resVersion).toMatch(/^\d+\.\d+\.\d+$/);
    expect(v.resVersion).toBe(gameVersionData.resVersion);
    expect(v.hash).toMatch(/^[0-9a-f]{12}$/);
    expect(Number.isNaN(Date.parse(v.builtAt))).toBe(false);
  });
});

describe('solver — bestSkill (colonne Damage de gear-solver)', () => {
  it('chaque perso porte un bestSkill entier > 0 sur S1/S2/S3 (burst 1..3 optionnel)', () => {
    // Le repli 1000 ‰ vit côté gear-solver : ici la donnée doit être COMPLÈTE —
    // un perso sans kit offensif en S1/S2/S3 serait une régression de l'extracteur.
    const missing = Object.entries(characters)
      .filter(([, c]) => !c.bestSkill)
      .map(([id]) => id);
    expect(missing).toEqual([]);
    for (const [id, c] of Object.entries(characters)) {
      const b = c.bestSkill!;
      expect(['S1', 'S2', 'S3'], id).toContain(b.slot);
      expect(Number.isInteger(b.factor) && b.factor > 0, `${id} factor ${b.factor}`).toBe(true);
      if (b.burst !== undefined) expect([1, 2, 3], id).toContain(b.burst);
    }
  });

  it('ordre de grandeur : facteurs dans [500, 5000] ‰ (des % ou un ×10 seraient une unité fausse)', () => {
    for (const [id, c] of Object.entries(characters)) {
      expect(c.bestSkill!.factor, id).toBeGreaterThanOrEqual(500);
      expect(c.bestSkill!.factor, id).toBeLessThanOrEqual(5000);
    }
  });
});

describe('solver — rotation (colonnes par tour de gear-solver)', () => {
  it('à côté de chaque bestSkill : Σ uses = cycle, factorPerTurn entier ≤ bestSkill.factor', () => {
    // Chaque tour joue un skill de base ≤ au meilleur hit (bursts compris) : une
    // moyenne au-dessus trahirait une unité ou un facteur faux.
    for (const [id, c] of Object.entries(characters)) {
      expect(!!c.rotation, id).toBe(!!c.bestSkill);
      const r = c.rotation!;
      expect(r.uses.S1 + r.uses.S2 + r.uses.S3, id).toBe(r.cycle);
      expect(Number.isInteger(r.factorPerTurn) && r.factorPerTurn > 0, id).toBe(true);
      expect(r.factorPerTurn, id).toBeLessThanOrEqual(c.bestSkill!.factor);
      // Facteurs par skill : ils recomposent la moyenne.
      if (r.factors) {
        const sum = (['S1', 'S2', 'S3'] as const).reduce(
          (a, s) => a + r.uses[s] * r.factors![s],
          0,
        );
        expect(Math.round(sum / r.cycle), id).toBe(r.factorPerTurn);
      }
    }
  });
});

describe('singleValue (constantes lues des tables)', () => {
  it('rend la valeur commune à toutes les lignes', () => {
    expect(singleValue([0.4, 0.4, 0.4], 'x')).toBe(0.4);
  });

  it('jette si un patch fait diverger la colonne (le contrat n’en porte qu’une)', () => {
    expect(() => singleValue([0.4, 0.5], 'x')).toThrow(/valeur unique/);
  });

  it('jette sur une colonne vide ou non numérique', () => {
    expect(() => singleValue([], 'x')).toThrow();
    expect(() => singleValue([Number.NaN], 'x')).toThrow();
  });
});

// ---- forme du contrat : chaque clé émise est déclarée ici -----------------------
/**
 * `'*'` = feuille non décrite (nombre, chaîne, booléen, null) ; `obj` = clés
 * fixes (`opt` : facultatives) ; `rec` = `Record<id, …>` ; `arr` = tableau.
 * `null` est accepté à toute place (`p2: null`, `ingredients: null`…).
 */
type Shape =
  | '*'
  | { obj: Record<string, Shape>; opt?: Record<string, Shape> }
  | { rec: Shape }
  | { arr: Shape };

const STAT: Shape = { obj: { st: '*', ap: '*', v: '*' } };
const COMBAT_EFFECT: Shape = {
  obj: { buffId: '*', type: '*', target: '*' },
  opt: { st: '*', ap: '*', v: '*', cond: '*' },
};
/** Ajout 20/12/2026 (règle (a)) : attaques servies et stat comparée d'un Chaos Module. */
const MODULE_EFFECT: Shape = {
  obj: COMBAT_EFFECT.obj,
  opt: { ...COMBAT_EFFECT.opt, skills: '*', dualOnly: '*', condStat: '*' },
};
/** Vente et désassemblage d'une pièce Chaos (carte « Scrap value »), mêmes champs qu'une entrée d'`equipment.json`. */
const CHAOS_SCRAP = {
  canSell: '*',
  sellPrice: '*',
  canDissolve: '*',
  dissolve: {
    obj: {
      assets: { arr: { obj: { type: '*', min: '*', max: '*' } } },
      items: { arr: { obj: { id: '*', min: '*', max: '*' } } },
    },
  },
} satisfies Record<string, Shape>;

/** Coût en objets (`hero-growth.json`), lignes d'un coffre (`chests.json`). */
const COSTS: Shape = { arr: { obj: { id: '*', count: '*' } } };
const CHEST_ITEMS: Shape = { arr: { obj: { id: '*', min: '*', max: '*' } } };
const CHEST_ASSETS: Shape = { arr: { obj: { type: '*', min: '*', max: '*' } } };

/** Passifs et geas de `boss-targets.json`. */
const BOSS_PASSIVES: Shape = {
  arr: {
    // `value` : absent d'`advantage` seulement (22/12/2026).
    obj: { id: '*', effect: '*' },
    opt: {
      value: '*',
      class: '*',
      element: '*',
      team: { obj: { count: '*' }, opt: { class: '*', element: '*' } },
      state: { obj: { en: '*' } },
      unless: '*',
      stacks: '*',
      per: '*',
      each: { obj: { max: '*' }, opt: { class: '*', element: '*' } },
      skills: '*',
      range: '*',
      when: '*',
      needs: { obj: { class: '*' } },
      turns: '*',
    },
  },
};
/** Champs communs à tous les modes de `boss-targets.json`. */
const BOSS_TARGET = {
  obj: {
    element: '*',
    enemies: '*',
    tiers: {
      rec: {
        obj: { def: '*', dmgRed: '*', hp: '*', atk: '*', eff: '*' },
        opt: { offElement: '*', exBuff: '*' },
      },
    },
    passives: BOSS_PASSIVES,
  },
  opt: {
    buffs: '*',
    immune: '*',
    statImmune: '*',
    defDownOnce: '*',
    uncounted: {
      arr: { obj: { what: { obj: { en: '*' } } }, opt: { class: '*', element: '*' } },
    },
  },
} satisfies Record<string, Record<string, Shape>>;

/** Les deux familles de `damage-nodes.json`. */
const DAMAGE_NODES: Shape = {
  rec: {
    obj: { values: '*' },
    opt: { hero: { obj: {}, opt: { element: '*', class: '*' } }, when: '*' },
  },
};

/** Entrée commune de `kitPen` et `eePen`. */
const PEN_SHAPE: { obj: Record<string, Shape>; opt: Record<string, Shape> } = {
  obj: { id: '*', value: '*' },
  opt: {
    skills: '*',
    shared: '*',
    target: {
      obj: {},
      opt: {
        boss: '*',
        element: '*',
        class: '*',
        weak: '*',
        singularity: '*',
        broken: '*',
        irregular: '*',
      },
    },
    state: { obj: { en: '*' } },
  },
};
const KIT_PEN = {
  obj: PEN_SHAPE.obj,
  opt: {
    ...PEN_SHAPE.opt,
    per: '*' as const,
    max: '*' as const,
    cap: '*' as const,
    minStars: '*' as const,
    minFusion: '*' as const,
  },
};

const DOT_SHAPE = {
  obj: { id: '*', type: '*', stat: '*', rate: '*', turns: '*', chance: '*' },
  opt: {
    stacks: '*',
    ignoresDef: '*',
    ignoreResist: '*',
    unique: '*',
    target: '*',
    when: '*',
    state: '*',
    eeFrom: '*',
    eeBelow: '*',
  },
} as const;
const DOT_BOOST_SHAPE = {
  obj: { id: '*', value: '*', types: '*', from: '*' },
  opt: { minStars: '*', minFusion: '*', levelThreshold: '*', target: '*', state: '*' },
} as const;
const CONTRACT_SHAPE: Record<string, Shape> = {
  'archive-bonus.json': { arr: { obj: { requiredCount: '*', level: '*' } } },
  'buffs.json': {
    rec: {
      arr: {
        obj: { st: '*', ap: '*', v: '*' },
        opt: {
          combatOnly: '*',
          name: '*',
          // Ajouts Chaos (11/12/2026) : contexte brut de la ligne.
          type: '*',
          trigger: '*',
          target: '*',
          targetElement: '*',
          ownerElement: '*',
        },
      },
    },
  },
  'characters.json': {
    rec: {
      obj: {
        name: '*',
        nickname: '*',
        cls: '*',
        element: '*',
        star: '*',
        // Cadeau préféré (suivi de progression des héros, 17/12/2026).
        gift: '*',
        ingredients: {
          obj: {
            base: '*',
            evoByLevel: '*',
            transcendByStar: '*',
            classPassive: '*',
            skill8ByLevel: '*',
            geasByNode: '*',
            s1ByLevel: '*',
            s2ByLevel: '*',
            s3ByLevel: '*',
          },
          // Fusionnés seulement (B56) ; seul encodage du noyau depuis le schema 2 (B67).
          opt: { corePassiveByFusion: '*' },
        },
        recommendSetId: '*',
      },
      opt: {
        dmgStat: '*',
        dmgSec: { arr: { obj: { stat: '*', ratio: '*' } } },
        // Ajout 20/12/2026 (règle (a)) : `dmgSec` garde sa forme.
        kitDmgSec: { arr: { obj: { stat: '*', ratio: '*' }, opt: { skills: '*', minStars: '*' } } },
        // Ajout 20/12/2026 (règle (a), `schema` inchangé).
        eeDmgSec: {
          arr: { obj: { stat: '*', ratio: '*', levelThreshold: '*' }, opt: { skills: '*' } },
        },
        // Ajout 20/12/2026 (règle (a), `schema` inchangé).
        teamPassives: {
          arr: {
            obj: { from: '*', effect: '*', ap: '*', value: '*', to: '*' },
            opt: {
              // Ajout 28/12/2026 : les apps déjà sorties écartent la ligne et l'annoncent.
              per: '*',
              minStars: '*',
              skill: '*',
              level: '*',
              eeLevel: '*',
              class: '*',
              element: '*',
              when: '*',
              dualOnly: '*',
              inSheet: '*',
              endsOnDeath: '*',
            },
          },
        },
        // Ajout 20/12/2026 (règle (a), `schema` inchangé).
        kitPen: { arr: KIT_PEN },
        eePen: { arr: { obj: { ...PEN_SHAPE.obj, levelThreshold: '*' }, opt: PEN_SHAPE.opt } },
        kitDmg: { arr: KIT_PEN },
        ownDebuffs: '*',
        advantage: { arr: { obj: { id: '*' }, opt: KIT_PEN.opt } },
        attackRange: '*',
        // Ajout 22/12/2026 (règle (a), `schema` inchangé).
        dots: { rec: { arr: DOT_SHAPE } },
        dotBoost: { arr: DOT_BOOST_SHAPE },
        form: {
          obj: { id: '*', attackRange: '*' },
          opt: Object.fromEntries(
            [
              'dmgStat',
              'dmgSec',
              'kitDmgSec',
              'noCrit',
              'kitPen',
              'kitDmg',
              'ownDebuffs',
              'advantage',
              'bestSkill',
              'rotation',
              'dots',
              'dotBoost',
            ].map((k) => [k, '*' as const]),
          ),
        },
        eeDmg: {
          arr: {
            obj: { ...PEN_SHAPE.obj, levelThreshold: '*' },
            opt: { ...PEN_SHAPE.opt, per: '*', cap: '*' },
          },
        },
        // Ajout 20/12/2026 (règle (a), `schema` inchangé).
        trust: { obj: { stat: '*', steps: '*' } },
        giftInfusion: '*',
        noCrit: '*',
        bestSkill: { obj: { slot: '*', factor: '*' }, opt: { burst: '*', unresolvedHits: '*' } },
        // Ajout C28 (règle (a), `schema` inchangé).
        rotation: {
          obj: { factorPerTurn: '*', cycle: '*', uses: { obj: { S1: '*', S2: '*', S3: '*' } } },
          // `factors` : ajout 20/12/2026 (règle (a)).
          opt: { approx: '*', factors: { obj: { S1: '*', S2: '*', S3: '*' } } },
        },
      },
    },
  },
  'char-level-max.json': {
    rec: { obj: { requireLevel: '*', maxLevel: '*', statModifierAfter100: '*' } },
  },
  'codex-curve.json': { arr: { obj: { atkPct: '*', defPct: '*', hpPct: '*' } } },
  'ee-passives.json': { rec: { arr: { obj: { levelThreshold: '*', st: '*', ap: '*', v: '*' } } } },
  'enhance.json': {
    obj: {
      enhanceFactor: '*',
      tierFactor: '*',
      maxEnhanceLevel: '*',
      singularity: { obj: { activation: '*', steps: { arr: '*' } } },
      expCurves: { rec: { arr: '*' } },
      // B62 (ajouts) : emplacements de gemme, cap et budgets de reforge.
      gemSlots: {
        obj: {
          baseByGrade: { obj: { normal: '*', magic: '*', rare: '*', unique: '*' } },
          unlocks: {
            obj: {
              exclusive: { arr: { obj: { enhanceLevel: '*', slots: '*' } } },
              ooparts: { arr: { obj: { enhanceLevel: '*', slots: '*' } } },
            },
          },
        },
      },
      reforge: { obj: { maxTicksPerSub: '*', countByStar: { rec: '*' }, ascendedBonus: '*' } },
    },
  },
  'equipment.json': {
    rec: {
      obj: {
        slot: '*',
        grade: '*',
        star: '*',
        classLimit: '*',
        setId: '*',
        armorSetId: '*',
        name: '*',
        mainGroup: '*',
        subGroup: '*',
        image: '*',
        effectIcon: '*',
        armorSetIcon: '*',
        class: '*',
      },
      // Ajouts G73 et A89 (règle (a), `schema` inchangé). G73 (règle (a), `schema` inchangé) : facultatives tant que la table
      // committée n'est pas régénérée (`datagen:build`, geste de Sevih), à passer
      // dans `obj` à la promotion.
      opt: {
        canSell: '*',
        sellPrice: '*',
        canDissolve: '*',
        dissolve: {
          obj: {
            assets: { arr: { obj: { type: '*', min: '*', max: '*' } } },
            items: { arr: { obj: { id: '*', min: '*', max: '*' } } },
          },
        },
        // A89 : omis quand 0 (taux neutre du client).
        enchantCostRate: '*',
      },
    },
  },
  'equipment-passives.json': {
    rec: {
      obj: { name: '*', textByTier: { arr: '*' } },
      opt: { statsByTier: { arr: { arr: STAT } } },
    },
  },
  'exp-character.json': { arr: '*' },
  'gems.json': { rec: { obj: { type: '*', level: '*', st: '*', ap: '*', v: '*' } } },
  // Ajout A83 (règle (a), `schema` inchangé).
  'items.json': {
    rec: {
      obj: {
        name: '*',
        icon: '*',
        itemType: '*',
        itemSubType: '*',
        grade: '*',
        canSell: '*',
        sellPrice: '*',
      },
    },
  },
  'multi-tier-passives.json': {
    rec: {
      obj: { name: '*', tiers: { arr: { obj: { unlockLevel: '*', isAdd: '*', desc: '*' } } } },
    },
  },
  // `f` / `max` : ajout A89 (mains d'EE, règle (a), `schema` inchangé).
  'options.json': {
    rec: { obj: {}, opt: { st: '*', ap: '*', v: '*', f: '*', max: '*', buffId: '*' } },
  },
  'progression.json': { obj: { evoUnlockLevel: { rec: '*' } } },
  'sets.json': {
    rec: {
      obj: {
        name: '*',
        desc: '*',
        levels: {
          arr: {
            obj: {
              level: '*',
              p2: STAT,
              p4: STAT,
              p2_desc: '*',
              p4_desc: '*',
              breakLimitCounts: { arr: '*' },
              ignoreLowSet: '*',
              combatEffects: {
                obj: { p2: { arr: COMBAT_EFFECT }, p4: { arr: COMBAT_EFFECT } },
              },
            },
          },
        },
      },
    },
  },
  'chaos-equipment.json': {
    obj: {
      // Carte « Scrap value » (13/12/2026, `schema` inchangé) : vente et désassemblage,
      // requis depuis le promote du 13/12.
      reactors: { rec: { obj: { grade: '*', slots: { arr: '*' }, ...CHAOS_SCRAP } } },
      reactorGroups: { rec: { arr: { obj: { id: '*', grade: '*', weight: '*' } } } },
      modules: { rec: { obj: { grade: '*', classLimit: '*', group: '*', ...CHAOS_SCRAP } } },
      prisms: { rec: { obj: { item: '*', element: '*', buffId: '*' } } },
    },
  },
  'personal-gift.json': {
    obj: { byNode: { rec: { obj: { source: '*', levels: '*' } } } },
  },
  // Ajout 20/12/2026 (`schema` inchangé), promu le 21/12.
  'gear-effects.json': {
    rec: {
      arr: {
        obj: { buff: '*', effect: '*', apply: '*', values: '*' },
        opt: Object.fromEntries(
          [
            'skills',
            'range',
            'to',
            'scale',
            'per',
            'notCritical',
            'target',
            'state',
            'trigger',
            'turns',
            'chances',
            'cooldowns',
            'stacks',
            'tooltipId',
          ].map((k) => [k, '*' as const]),
        ),
      },
    },
  },
  // Ajout 20/12/2026 (`schema` inchangé), promu le 21/12.
  'damage-nodes.json': {
    obj: {
      geas: DAMAGE_NODES,
      // Ajout 21/12/2026 (demande de gear-solver).
      launch: {
        rec: {
          obj: { buff: '*' },
          opt: { hero: { obj: {}, opt: { element: '*', class: '*' } }, when: '*' },
        },
      },
      personalGift: DAMAGE_NODES,
    },
  },
  'chaos-module-options.json': {
    rec: {
      obj: {
        group: '*',
        classLimit: '*',
        effect: '*',
        level: '*',
        // Ajout 13/12/2026 (demande de gear-solver), promu le 13/12 : requis.
        grade: '*',
        weight: '*',
        buffId: '*',
        name: '*',
        desc: '*',
        combatOnly: '*',
        combatEffects: { arr: MODULE_EFFECT },
      },
    },
  },
  'singularity-options.json': {
    rec: { obj: { st: '*', ap: '*', v: '*', name: '*', desc: '*', combatOnly: '*' } },
  },
  'sub-ticks.json': {
    rec: {
      obj: {},
      opt: Object.fromEntries(
        ['atk', 'atkPct', 'def', 'defPct', 'hp', 'hpPct'].map((k) => [
          k,
          { obj: { step: '*', percent: '*' } },
        ]),
      ),
    },
  },
  'stat-keys.json': { rec: { rec: { obj: { key: '*', percent: '*', abbr: '*' } } } },
  'trust-buffs.json': {
    arr: { obj: { tier: '*', buffId: '*', stat: '*', apply: '*', value: '*' } },
  },
  'trust-character.json': { arr: '*' },
  'team-bosses.json': {
    obj: {
      modes: {
        arr: {
          obj: {
            id: '*',
            name: '*',
            icon: '*',
            bosses: {
              arr: {
                obj: {
                  id: '*',
                  name: '*',
                  image: '*',
                  windows: { arr: { obj: { start: '*', end: '*' } } },
                },
                opt: { element: '*' },
              },
            },
          },
        },
      },
    },
    // Ajout 20/12/2026 (règle (a)).
    opt: {
      lineups: {
        obj: {
          singularity: { rec: { obj: { boss: '*' } } },
          worldBoss: { rec: { obj: { boss: '*', league: '*' } } },
          guildRaid: { rec: { obj: { boss: '*', name: '*', grade: '*' } } },
          pursuit: {
            rec: {
              obj: { name: '*', element: '*', image: '*' },
              opt: { boss: '*', difficulty: '*' },
            },
          },
        },
      },
      // Ajout 23/12/2026 (règle (a)).
      worldBossSeasons: {
        arr: {
          obj: {
            season: '*',
            boss: '*',
            start: '*',
            end: '*',
            leagues: {
              arr: {
                obj: {
                  id: '*',
                  level: '*',
                  dungeon: '*',
                  name: '*',
                  teams: '*',
                  starRate: '*',
                  minDamage: '*',
                },
                opt: {
                  supporters: { arr: { obj: {}, opt: { class: '*', element: '*', rate: '*' } } },
                },
              },
            },
          },
        },
      },
    },
  },
  // Ajout 20/12/2026 (`schema` inchangé) ; World Boss et Guild Raid le 22/12/2026,
  // Chaos Rift le 25/12/2026, facultatifs tant que le fichier promu ne les porte pas.
  'boss-targets.json': {
    obj: {
      modes: {
        obj: {
          'dimensional-singularity': {
            obj: {
              exBuffs: { rec: { obj: { value: '*' }, opt: { class: '*', element: '*' } } },
              bosses: { rec: BOSS_TARGET },
            },
          },
        },
        opt: {
          'world-boss': {
            obj: {
              bosses: {
                rec: {
                  obj: { place: '*', name: '*', league: '*', phase: '*', ...BOSS_TARGET.obj },
                  opt: BOSS_TARGET.opt,
                },
              },
            },
          },
          'chaos-rift': {
            obj: {
              effects: { rec: { obj: {}, opt: { hp: '*', atk: '*', dmgRed: '*', final: '*' } } },
              bosses: { rec: BOSS_TARGET },
            },
          },
          'guild-raid': {
            obj: {
              bosses: {
                rec: {
                  obj: { place: '*', name: '*', role: '*', ...BOSS_TARGET.obj },
                  opt: {
                    ...BOSS_TARGET.opt,
                    geas: {
                      arr: {
                        obj: { id: '*', desc: { obj: { en: '*' } }, passives: BOSS_PASSIVES },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  },
  // Ajout 22/12/2026 (`schema` inchangé).
  'chaos-rift.json': {
    obj: {
      heroUses: '*',
      depthsGauge: '*',
      entries: { obj: { daily: '*', buy: '*', price: '*' } },
      tiers: { rec: '*' },
      effects: { rec: { obj: { desc: { obj: { en: '*' } }, icon: '*' } } },
      bosses: { rec: { obj: { needs: { arr: { obj: { element: '*', count: '*' } } } } } },
      draws: {
        rec: {
          arr: {
            obj: { wave: '*', boss: '*', effects: '*', gold: '*', items: COSTS },
            opt: { dropUp: '*' },
          },
        },
      },
    },
  },
  // Suivi de progression des héros (17/12/2026, `schema` inchangé).
  'hero-growth.json': {
    obj: {
      limitBreak: {
        rec: {
          arr: {
            obj: { step: '*', fromLevel: '*', maxLevel: '*', itemId: '*', count: '*', gold: '*' },
          },
        },
      },
      skillUpgrade: { rec: { arr: { obj: { level: '*', gold: '*', items: COSTS } } } },
      ee: { arr: { obj: { level: '*', gold: '*', items: COSTS } } },
      transcend: {
        obj: {
          byStar: { rec: { arr: { obj: { star: '*', pieces: '*', gold: '*' } } } },
          overrides: { rec: { arr: { obj: { star: '*', pieces: '*', gold: '*' } } } },
        },
      },
      fusion: {
        arr: {
          obj: {
            baseId: '*',
            fusionId: '*',
            requiredStar: '*',
            levels: { arr: { obj: { level: '*', items: COSTS } } },
          },
        },
      },
      xpFood: { arr: { obj: { id: '*', xp: '*' } } },
      gifts: {
        arr: { obj: { id: '*', points: '*', presentType: '*' }, opt: { characterId: '*' } },
      },
      preferredGiftBonus: '*',
    },
    opt: {
      // Ajout du 18/12/2026 : coût des nœuds du Personal Gift (solver-hero-growth.ts).
      personalGift: {
        obj: {
          nodes: {
            arr: {
              obj: {
                id: '*',
                name: '*',
                tree: '*',
                main: '*',
                requireMainLevel: '*',
                levels: {
                  arr: { obj: { level: '*', gold: '*', items: COSTS, personalAsset: '*' } },
                },
              },
              opt: { limitedBy: '*' },
            },
          },
        },
      },
    },
  },
  'chests.json': {
    rec: {
      obj: { mode: '*', items: CHEST_ITEMS },
      opt: {
        gold: { obj: { min: '*', max: '*' } },
        assets: CHEST_ASSETS,
        draws: { arr: { obj: { items: CHEST_ITEMS }, opt: { assets: CHEST_ASSETS } } },
      },
    },
  },
  'version.json': { obj: { schema: '*', resVersion: '*', hash: '*', builtAt: '*' } },
};

/** Écarts de forme, un par chemin générique (`*` = un id, `[]` = un élément). */
function shapeErrors(value: unknown, shape: Shape, path: string, out: Set<string>): void {
  if (shape === '*' || value === null) return;
  if ('arr' in shape) {
    if (!Array.isArray(value)) out.add(`${path} : tableau attendu`);
    else for (const v of value) shapeErrors(v, shape.arr, `${path}[]`, out);
    return;
  }
  if (typeof value !== 'object' || Array.isArray(value)) {
    out.add(`${path} : objet attendu`);
    return;
  }
  const o = value as Record<string, unknown>;
  if ('rec' in shape) {
    for (const v of Object.values(o)) shapeErrors(v, shape.rec, `${path} › *`, out);
    return;
  }
  const opt = shape.opt ?? {};
  for (const k of Object.keys(shape.obj))
    if (!(k in o)) out.add(`${path} : clé obligatoire « ${k} » absente`);
  for (const [k, v] of Object.entries(o)) {
    const sub = shape.obj[k] ?? opt[k];
    if (sub === undefined) out.add(`${path} : clé « ${k} » non déclarée`);
    else shapeErrors(v, sub, `${path}.${k}`, out);
  }
}

const SHAPE_RULE =
  'Forme du contrat solver changée. Un AJOUT se déclare dans CONTRACT_SHAPE ' +
  '(solver.test.ts), `schema` inchangé. Un retrait, un renommage ou un changement ' +
  'de sens monte SOLVER_SCHEMA et attend la release de gear-solver qui le lit : ' +
  '(a) → (b) → (c), en-tête de datagen/generators/solver.ts.';

/**
 * Déclarés mais pas encore promus (`datagen:promote --apply`, geste de Sevih) :
 * absents du committé sans casser le test, vérifiés dès qu'ils y sont ; l'entrée
 * part une fois le fichier committé. Vide quand rien n'attend.
 */
const AWAITING_PROMOTION = new Set<string>([]);

describe('moduleOptionGradeOf — rang d’une option de Chaos Module (R-113)', () => {
  it('lit OptionGrade, pas Level : un Rare de niveau 1 rend le rang 6 (A)', () => {
    expect(moduleOptionGradeOf({ ID: '340001', Level: '1', OptionGrade: '6' })).toBe(6);
    expect(moduleOptionGradeOf({ ID: '336011', Level: '2', OptionGrade: '7' })).toBe(7);
    expect(moduleOptionGradeOf({ ID: '330001', Level: '1', OptionGrade: '1' })).toBe(1);
  });

  it('lève sans OptionGrade ou hors d’un entier de 1 à 10', () => {
    expect(() => moduleOptionGradeOf({ ID: '340001', Level: '1' })).toThrow(/340001.*hors 1 à 10/);
    for (const g of ['', '0', '11', '2.5', 'x'])
      expect(() => moduleOptionGradeOf({ ID: '340001', Level: '1', OptionGrade: g }), g).toThrow(
        /340001.*hors 1 à 10/,
      );
  });
});

describe('solver — forme du contrat (clés déclarées, règle (a) → (b) → (c))', () => {
  const dir = resolve('data/generated/solver');
  const promoted = Object.keys(CONTRACT_SHAPE).filter(
    (f) => !AWAITING_PROMOTION.has(f) || existsSync(resolve(dir, f)),
  );

  it('les fichiers émis sont exactement ceux de CONTRACT_SHAPE', () => {
    const files = readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .sort();
    expect(files, SHAPE_RULE).toEqual(promoted.sort());
  });

  it.each(promoted)('%s : ni clé en plus ni clé en moins', (file) => {
    const data: unknown = JSON.parse(readFileSync(resolve(dir, file), 'utf8'));
    const errors = new Set<string>();
    shapeErrors(data, CONTRACT_SHAPE[file], file, errors);
    expect([...errors], SHAPE_RULE).toEqual([]);
  });
});

// ---- C1 : un effet de combat de set (IOT_BUFF) n'est pas une stat de fiche -------
describe('solver — sets : p2 / p4 = stats de fiche seulement', () => {
  it('les neuf effets IOT_BUFF autrefois convertis en stat sont à null', () => {
    const at = (id: string, level: number) => sets[id].levels.find((l) => l.level === level)!;
    const nulls: [string, number, 'p2' | 'p4'][] = [
      ['17', 1, 'p2'],
      ['17', 1, 'p4'],
      ['17', 2, 'p2'],
      ['17', 2, 'p4'],
      ['20', 1, 'p2'],
      ['20', 2, 'p2'],
      ['21', 1, 'p2'],
      ['21', 2, 'p2'],
      ['18', 2, 'p4'],
    ];
    for (const [id, level, p] of nulls) expect(at(id, level)[p], `${id} L${level} ${p}`).toBeNull();
  });

  it('aucun p2 / p4 ne vient d’un IOT_BUFF : prose du jeu ⇒ null, et ni DMG ni réduction', () => {
    // La prose d'un palier `IOT_STAT` est la synthèse « <Libellé> +<valeur> » ;
    // celle d'un palier à buff est la description du jeu (cf. `setProse`).
    const SYNTH = /^[A-Za-z ]+ \+[\d.]+%?$/;
    const bad: string[] = [];
    for (const [id, s] of Object.entries(sets)) {
      for (const l of s.levels) {
        for (const p of ['p2', 'p4'] as const) {
          const e = l[p];
          const desc = l[`${p}_desc`];
          if (!e) continue;
          if (e.st === 'ST_DMG_BOOST' || e.st === 'ST_DMG_REDUCE_RATE')
            bad.push(`${id} L${l.level} ${p} ${e.st}`);
          if (desc && !SYNTH.test(desc))
            bad.push(`${id} L${l.level} ${p} prose du jeu « ${desc} »`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});

// ---- B53 : effets de combat des sets (IOT_BUFF), pour l'affichage seulement ----
describe('solver — sets : combatEffects (affichage, jamais la fiche)', () => {
  const at = (id: string, level: number) => sets[id].levels.find((l) => l.level === level)!;

  it('Pulverization niveau 2 : 2P BT_DMG_TARGET_BREAK 700, 4P son propre buff (_17_1) à 500, sur ME', () => {
    // Le 4P passe par la correction de `setBuffId` (la table du jeu y recopie le 2P).
    const effect = (buffId: string, v: number) => [
      { buffId, type: 'BT_DMG_TARGET_BREAK', ap: 'OAT_RATE', v, target: 'ME' },
    ];
    expect(at('17', 2).combatEffects.p2).toEqual(effect('BID_ITEM_UO_SET_17', 700));
    expect(at('17', 2).combatEffects.p4).toEqual(effect('BID_ITEM_UO_SET_17_1', 500));
  });

  it('Weakness niveau 2 : BT_DMG_REDUCE −350 sur ENEMY_TEAM (signe et cible bruts)', () => {
    expect(at('20', 2).combatEffects.p2).toEqual([
      {
        buffId: 'BID_ITEM_UO_SET_20',
        type: 'BT_DMG_REDUCE',
        ap: 'OAT_RATE',
        v: -350,
        target: 'ENEMY_TEAM',
        cond: 'OWNER_HAS_BUFF',
      },
    ]);
    expect(at('20', 2).combatEffects.p4).toBeNull();
  });

  it('Revenge niveau 2 : 4P BT_STAT_OWNER_LOST_HP_RATE_HALF', () => {
    expect(at('15', 2).combatEffects.p4?.map((e) => e.type)).toEqual([
      'BT_STAT_OWNER_LOST_HP_RATE_HALF',
    ]);
  });

  it('Immunity niveau 2 : 4P BID_ITEM_UO_SET_18_1 (ligne de niveau 2 seule) résolu', () => {
    expect(at('18', 2).combatEffects.p4).toEqual([
      {
        buffId: 'BID_ITEM_UO_SET_18_1',
        type: 'BT_DMG_REDUCE',
        ap: 'OAT_RATE',
        v: 300,
        target: 'ME',
      },
    ]);
  });

  it('Attack (stats pures) : combatEffects à null des deux côtés', () => {
    for (const l of sets['1'].levels) expect(l.combatEffects).toEqual({ p2: null, p4: null });
  });

  it('p2 / p4 et combatEffects ne se recouvrent jamais', () => {
    const both: string[] = [];
    for (const [id, s] of Object.entries(sets))
      for (const l of s.levels)
        for (const p of ['p2', 'p4'] as const)
          if (l[p] && l.combatEffects[p]) both.push(`${id} L${l.level} ${p}`);
    expect(both).toEqual([]);
  });
});

// ---- O5 : niveau par pièce et ignoreLowSet, rejoués comme l'en-tête de solver.ts --
/** Bonus de set sur `stat` (valeur brute) pour des pièces aux breakthroughs donnés. */
function setBonus(setId: string, breakthroughs: number[], stat: string): number {
  const levels = sets[setId].levels;
  const pieceLevel = (bt: number) => levels.find((l) => l.breakLimitCounts.includes(bt))!.level;
  const lv = breakthroughs.map(pieceLevel).sort((a, b) => b - a);
  const row = (n: number) => levels.find((l) => l.level === Math.min(...lv.slice(0, n)))!;
  const r2 = lv.length >= 2 ? row(2) : null;
  const r4 = lv.length >= 4 ? row(4) : null;
  const p2 = r2?.p2?.st === stat ? r2.p2 : null;
  const p4 = r4?.p4?.st === stat ? r4.p4 : null;
  return (p2 && !(p4 && r4!.ignoreLowSet) ? p2.v : 0) + (p4 ? p4.v : 0);
}

describe('solver — sets : paliers par pièce et ignoreLowSet (O5)', () => {
  it('chaque niveau d’un set d’armure porte ses breakthroughs, disjoints d’un niveau à l’autre', () => {
    for (const id of ['1', '13']) {
      const all = sets[id].levels.flatMap((l) => l.breakLimitCounts).sort();
      expect(all, id).toEqual([0, 1, 2, 3, 4]);
    }
  });

  it('Attack niveaux [2,2,1,1] → 55 % (35 + 20)', () => {
    expect(setBonus('1', [4, 4, 3, 3], 'ST_ATK')).toBe(550);
  });

  it('Speed : [2,2,1,1] → 25 %, [2,2,2,2] → 25 %, [2,2,1] → 13 %', () => {
    // [2,2,1,1] : le 2P de niveau 2 (13 %) est écarté par l'ignoreLowSet du 4P de niveau 1.
    expect(setBonus('13', [4, 4, 3, 3], 'ST_SPEED')).toBe(250);
    expect(setBonus('13', [4, 4, 4, 4], 'ST_SPEED')).toBe(250);
    expect(setBonus('13', [4, 4, 3], 'ST_SPEED')).toBe(130);
  });
});

// ---- M2 / M3 : uniques qui touchent la fiche ----------------------------------------
describe('solver — uniques de fiche (equipment-passives, ee-passives)', () => {
  const PHANTASM = [
    '24',
    '174',
    '324',
    '474',
    '624',
    '774',
    '92201',
    '92202',
    '92203',
    '93391',
    '93392',
    '93393',
  ];
  const BRIAREOS = ['1797', '93291', '93292', '93293'];

  it('statsByTier sur Phantasm Necrosis et Ambition de Briaréos, et nulle part ailleurs', () => {
    const withStats = Object.keys(equipmentPassives).filter(
      (id) => equipmentPassives[id].statsByTier,
    );
    expect(withStats.sort()).toEqual([...PHANTASM, ...BRIAREOS].sort());
  });

  it('Phantasm Necrosis : SPD −300 OAT_RATE aux cinq paliers ; Briaréos : RES 200 → 400', () => {
    for (const id of PHANTASM) {
      expect(equipmentPassives[id].statsByTier, id).toEqual(
        Array.from({ length: 5 }, () => [{ st: 'ST_SPEED', ap: 'OAT_RATE', v: -300 }]),
      );
    }
    for (const id of BRIAREOS) {
      expect(equipmentPassives[id].statsByTier, id).toEqual(
        [200, 250, 300, 350, 400].map((v) => [{ st: 'ST_BUFF_RESIST', ap: 'OAT_RATE', v }]),
      );
    }
  });

  it('statsByTier suit textByTier, palier par palier', () => {
    for (const [id, e] of Object.entries(equipmentPassives))
      if (e.statsByTier) expect(e.statsByTier.length, id).toBe(e.textByTier.length);
  });

  it('EE de Fatal (2000078) : l’option unique IOT_STAT CHD +300 OAT_ADD à +10', () => {
    expect(eePassives['2000078']).toEqual([
      { levelThreshold: 10, st: 'ST_CRITICAL_DMG_RATE', ap: 'OAT_ADD', v: 300 },
    ]);
  });
});

describe('solver — libellés des mains d’EE (R12)', () => {
  // Relation, pas une chaîne du jour : la fiche porte sur chaque option d'EE le
  // libellé de `conditionalLabel` (élément de `BuffConditionValue`), le contrat
  // doit dire le même.
  const buffs = buffsData as unknown as Record<string, ({ name?: string } | null)[]>;
  const pools = poolsData as unknown as Record<string, { buff?: string; label?: { en: string } }[]>;
  const fiche = new Map<string, string>();
  for (const rows of Object.values(pools))
    for (const o of rows) if (o.buff && o.label?.en) fiche.set(o.buff, o.label.en);

  it('BID_CEQUIP_MAIN_DMG_REDUCE_FIRE : le libellé du jeu, pas l’élément du suffixe', () => {
    const bid = 'BID_CEQUIP_MAIN_DMG_REDUCE_FIRE';
    expect(fiche.get(bid)).toBeTruthy();
    expect(buffs[bid].find(Boolean)?.name).toBe(fiche.get(bid));
    expect(fiche.get(bid)).not.toMatch(/Fire/);
  });

  it('chaque main d’EE conditionnée porte, à tous les niveaux, le libellé de la fiche', () => {
    expect(fiche.size).toBeGreaterThan(0);
    for (const [bid, label] of fiche)
      if (bid.startsWith('BID_CEQUIP_MAIN_'))
        for (const lv of buffs[bid] ?? []) if (lv) expect(lv.name, bid).toBe(label);
  });
});

describe('solver — taux d’enchantement et ligne Hit AP / Kill AP des EE (A89)', () => {
  it('enchantCostRateOf : omis quand 0 ou vide, entier émis tel quel, refus hors entier ≥ 0', () => {
    expect(enchantCostRateOf({ ID: '1' })).toEqual({});
    expect(enchantCostRateOf({ ID: '1', ItemEnchantCostRate: '0' })).toEqual({});
    expect(enchantCostRateOf({ ID: '1', ItemEnchantCostRate: '300' })).toEqual({
      enchantCostRate: 300,
    });
    expect(enchantCostRateOf({ ID: '1', ItemEnchantCostRate: '1000' })).toEqual({
      enchantCostRate: 1000,
    });
    expect(() => enchantCostRateOf({ ID: '1', ItemEnchantCostRate: 'x' })).toThrow(/A89/);
    expect(() => enchantCostRateOf({ ID: '1', ItemEnchantCostRate: '-5' })).toThrow(/A89/);
  });

  it('equipment : enchantCostRate entier > 0, Festival 5★ et arme débutant présents', () => {
    const rated = Object.entries(equipment).filter(([, e]) => e.enchantCostRate !== undefined);
    for (const [id, e] of rated) {
      expect(Number.isInteger(e.enchantCostRate), id).toBe(true);
      expect(e.enchantCostRate, id).toBeGreaterThan(0);
    }
    // 27 modèles au patch 1.11.601 : 10 Festival 5★ (300), 16 « Settlement » 6★
    // (300), l'arme débutant 650 (500).
    expect(rated.length).toBeGreaterThanOrEqual(27);
    expect(equipment['645']?.enchantCostRate).toBe(300);
    expect(equipment['650']?.enchantCostRate).toBe(500);
    expect(equipment['1']?.enchantCostRate).toBeUndefined();
  });

  it('options : une ligne IOT_BUFF à stat porte st / ap / f / max ET buffId (mains d’EE)', () => {
    const withStat = Object.entries(options).filter(([, o]) => o.buffId && o.st);
    expect(withStat.length).toBeGreaterThanOrEqual(130);
    for (const [id, o] of withStat) {
      expect(['ST_HIT_AP', 'ST_KILL_AP'], id).toContain(o.st);
      expect(o.ap, id).toBe('OAT_ADD');
      expect(Number.isInteger(o.f) && o.f! > 0, id).toBe(true);
      expect(Number.isInteger(o.max) && o.max! >= o.f!, id).toBe(true);
      expect(o.buffId?.startsWith('BID_CEQUIP_MAIN_'), id).toBe(true);
      expect(o.v, id).toBeUndefined();
    }
    expect(options['20001']).toEqual({
      st: 'ST_HIT_AP',
      ap: 'OAT_ADD',
      f: 1,
      max: 10,
      buffId: 'BID_CEQUIP_MAIN_DMG_REDUCE_FIRE',
    });
    expect(options['20002']).toMatchObject({ st: 'ST_KILL_AP', f: 2, max: 20 });
    // Une ligne IOT_BUFF sans stat (ooparts) reste un simple renvoi.
    expect(options['10001']).toEqual({ buffId: 'BID_ITEM_STAT_OOPARTS_ATK_4' });
  });
});

describe('solver — stat-keys (L6) : ST_* / OAT_* vers la clé du contrat', () => {
  const statKeys = statKeysData as Record<
    string,
    Record<string, { key: string; percent: boolean; abbr: string | null }>
  >;
  const lines = Object.entries(statKeys).flatMap(([st, byAp]) =>
    Object.entries(byAp).map(([ap, l]) => [st, ap, l.key, l.percent, l.abbr] as const),
  );

  it('le fichier committé est la table de datagen/lib/stat-keys.ts', () => {
    expect(statKeys).toEqual(statKeysFile());
  });

  it('toute paire des fichiers committés a sa ligne (la garde de buildSolver)', () => {
    const dir = resolve('data/generated/solver');
    const files = readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => [f, JSON.parse(readFileSync(resolve(dir, f), 'utf8'))] as [string, unknown]);
    expect(missingStatKeys(files)).toEqual([]);
  });

  it('la garde voit une paire inconnue, en st/ap comme en stat/apply', () => {
    expect(
      missingStatKeys([
        ['a.json', { x: [{ st: 'ST_WG', ap: 'OAT_ADD', v: 1 }] }],
        ['b.json', [{ stat: 'ST_ATK', apply: 'OAT_NONE', value: 1 }]],
        ['c.json', { dmgSec: [{ stat: 'def', ratio: 1 }] }],
      ]),
    ).toEqual([
      { st: 'ST_WG', ap: 'OAT_ADD', file: 'a.json' },
      { st: 'ST_ATK', ap: 'OAT_NONE', file: 'b.json' },
    ]);
  });

  it('les 26 lignes : clé, nature « % », abréviation du wiki', () => {
    expect(lines).toEqual([
      ['ST_HP', 'OAT_ADD', 'hp', false, 'HP'],
      ['ST_HP', 'OAT_RATE', 'hpPct', true, 'HP%'],
      ['ST_SPEED', 'OAT_ADD', 'spd', false, 'SPD'],
      ['ST_SPEED', 'OAT_RATE', 'spdPct', true, 'SPD'],
      ['ST_ATK', 'OAT_ADD', 'atk', false, 'ATK'],
      ['ST_ATK', 'OAT_RATE', 'atkPct', true, 'ATK%'],
      ['ST_DEF', 'OAT_ADD', 'def', false, 'DEF'],
      ['ST_DEF', 'OAT_RATE', 'defPct', true, 'DEF%'],
      ['ST_DMG_REDUCE_RATE', 'OAT_ADD', 'dmgRed', true, 'DMG RED%'],
      ['ST_DMG_REDUCE_RATE', 'OAT_RATE', 'dmgRed', true, 'DMG RED%'],
      ['ST_CRITICAL_RATE', 'OAT_ADD', 'chc', true, 'CHC'],
      ['ST_CRITICAL_DMG_RATE', 'OAT_ADD', 'chd', true, 'CHD'],
      ['ST_PIERCE_POWER_RATE', 'OAT_ADD', 'pen', true, 'PEN%'],
      ['ST_VAMPIRIC', 'OAT_ADD', 'lifesteal', true, 'LS'],
      ['ST_AVOID', 'OAT_ADD', 'avoid', false, null],
      ['ST_BUFF_CHANCE', 'OAT_ADD', 'eff', false, 'EFF'],
      ['ST_BUFF_CHANCE', 'OAT_RATE', 'effRate', true, 'EFF%'],
      ['ST_BUFF_RESIST', 'OAT_ADD', 'res', false, 'RES'],
      ['ST_BUFF_RESIST', 'OAT_RATE', 'resRate', true, 'RES%'],
      ['ST_HIT_AP', 'OAT_ADD', 'hitAp', false, null],
      ['ST_ENTER_AP', 'OAT_ADD', 'enterAp', false, null],
      ['ST_KILL_AP', 'OAT_ADD', 'killAp', false, null],
      ['ST_COUNTER_RATE', 'OAT_ADD', 'counter', true, null],
      ['ST_DMG_BOOST', 'OAT_ADD', 'dmgInc', true, 'DMG UP%'],
      ['ST_DMG_BOOST', 'OAT_RATE', 'dmgInc', true, 'DMG UP%'],
      ['ST_E_CRI_DMG_REDUCE', 'OAT_ADD', 'cdmgRed', true, 'CDMG RED%'],
    ]);
  });

  it.each(lines)('%s / %s : percent d’accord avec formatStatValue', (st, ap, _key, percent) => {
    expect(formatStatValue(ap, 100, statSlug(st)!).endsWith('%')).toBe(percent);
  });
});

// ---- B62 : règles recopiées par gear-solver, émises par le contrat ---------------
describe('solver — règles émises (B62) : gemmes, reforge, évolution, combatOnly', () => {
  const buffs = buffsData as unknown as Record<string, ({ combatOnly?: true } | null)[]>;
  const progression = progressionData as { evoUnlockLevel: Record<string, number> };

  it('enhance.gemSlots : 4 en unique, un emplacement de plus à +5 sur exclusive et ooparts', () => {
    expect(enhance.gemSlots).toEqual({
      baseByGrade: { normal: 1, magic: 2, rare: 3, unique: 4 },
      unlocks: {
        exclusive: [{ enhanceLevel: 5, slots: 1 }],
        ooparts: [{ enhanceLevel: 5, slots: 1 }],
      },
    });
  });

  it('enhance.reforge : 6 paliers par sous-stat, 1 à 6 reforges par étoile, +3 en Singularité', () => {
    expect(enhance.reforge).toEqual({
      maxTicksPerSub: 6,
      countByStar: { '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6 },
      ascendedBonus: 3,
    });
  });

  it('progression.evoUnlockLevel : les huit paliers', () => {
    expect(progression.evoUnlockLevel).toEqual({
      '2': 20,
      '3': 40,
      '4': 60,
      '5': 80,
      '6': 100,
      '7': 105,
      '8': 110,
      '9': 120,
    });
  });

  it('buffs.combatOnly : par le prédicat de fiche, pas par le nom', () => {
    const flags = (bid: string) => buffs[bid].map((e) => e?.combatOnly ?? false);
    expect(flags('BID_CEQUIP_MAIN_DMG_REDUCE_CORE')).toEqual(Array(11).fill(true));
    expect(flags('BID_CEQUIP_MAIN_DMG_FIRE').every(Boolean)).toBe(true);
    for (const bid of ['BID_CEQUIP_MAIN_BUFF_CHANCE_CORE', 'BID_ITEM_STAT_OOPARTS_ATK_6']) {
      expect(buffs[bid].length, bid).toBeGreaterThan(0);
      expect(flags(bid).some(Boolean), bid).toBe(false);
    }
  });

  const gemRow = (ID: string, ItemSubType: string, EnchantLevel: string, GemSlot: string): Row => ({
    ID,
    ItemSubType,
    EnchantLevel,
    GemSlot,
  });
  it('gemSlotRules : unlocks triés par slot, jette sur table vide, slot absent ou inconnu', () => {
    const rows = [
      gemRow('1', 'ITS_EQUIP_EXCLUSIVE', '5', '1'),
      gemRow('2', 'ITS_EQUIP_EXCLUSIVE', '3', '0'),
      gemRow('3', 'ITS_EQUIP_OOPARTS', '8', '1'),
      gemRow('4', 'ITS_EQUIP_OOPARTS', '2', '1'),
    ];
    expect(gemSlotRules(rows).unlocks).toEqual({
      exclusive: [{ enhanceLevel: 5, slots: 1 }],
      ooparts: [
        { enhanceLevel: 2, slots: 1 },
        { enhanceLevel: 8, slots: 1 },
      ],
    });
    expect(() => gemSlotRules([])).toThrow(/aucune ligne ITS_EQUIP_EXCLUSIVE/);
    expect(() => gemSlotRules(rows.slice(0, 2))).toThrow(/aucune ligne ITS_EQUIP_OOPARTS/);
    expect(() => gemSlotRules([...rows, gemRow('5', 'ITS_EQUIP_WEAPON', '5', '1')])).toThrow(
      /ITS_EQUIP_WEAPON » hors des slots/,
    );
  });

  it('solverItems : objets hors équipement seulement, nom EN, conversions, tri par id', () => {
    const rows: Row[] = [
      {
        ID: '21104',
        NameID: 'ITEM_EQUIP_MATERIAL_04_NAME',
        IconName: 'TI_Item_Growth_Dissolve_04',
        ItemType: 'IT_MATERIAL',
        ItemSubType: 'ITS_MATERIAL_EQUIP_TRANSCEND',
        ItemGrade: 'IG_UNIQUE',
        CanSell: 'True',
        SellPrice: '400',
      },
      {
        ID: '1',
        NameID: 'ITEM_WEAPON_N_1_NAME',
        IconName: 'TI_Equipment_Weapon_01',
        ItemType: 'IT_EQUIP',
        ItemSubType: 'ITS_EQUIP_WEAPON',
        ItemGrade: 'IG_NORMAL',
        CanSell: 'True',
        SellPrice: '360',
      },
      {
        ID: '9000',
        NameID: 'ITEM_SANS_TEXTE',
        IconName: '',
        ItemType: 'IT_BOX',
        ItemSubType: 'ITS_BOX_RANDOM',
        ItemGrade: 'IG_RARE',
        CanSell: 'False',
      },
    ];
    const textItem = new Map([
      ['ITEM_EQUIP_MATERIAL_04_NAME', 'Legendary Reforge Catalyst'],
      ['ITEM_WEAPON_N_1_NAME', 'Sword'],
    ]);
    const items = solverItems(rows, { '1': {} }, textItem);
    expect(Object.keys(items)).toEqual(['9000', '21104']);
    expect(items['21104']).toEqual({
      name: 'Legendary Reforge Catalyst',
      icon: 'TI_Item_Growth_Dissolve_04',
      itemType: 'IT_MATERIAL',
      itemSubType: 'ITS_MATERIAL_EQUIP_TRANSCEND',
      grade: 'IG_UNIQUE',
      canSell: true,
      sellPrice: 400,
    });
    expect(items['9000']).toMatchObject({ name: null, icon: null, canSell: false, sellPrice: 0 });
  });

  // G73 : vente et désassemblage d'un templet d'équipement.
  const scrapTables = rewardTables(
    [
      // assets (or min ≠ max, cristal simple) + groupe statique à min ≠ max
      {
        ID: '700',
        CreditMin: '1000',
        CreditMax: '3000',
        Crystal: '5',
        StaticGroupID: '7000',
        RandomGroupID: '7009',
      },
      // objet-groupe : compté autant que de tirages random, statiques ignorés
      {
        ID: '701',
        RandomGroupID: '7009,7009,7009',
        GroupItemID: '10001001',
        StaticGroupID: '7000',
      },
      { ID: '702', Stamina: '10' },
      { ID: '703', StaticGroupID: '7001' },
    ],
    [
      { ID: '1', GroupID: '7000', Type: 'RIT_ITEM', TypeID: '21104', MinCount: '5', MaxCount: '8' },
      { ID: '2', GroupID: '7000', Type: 'RIT_ITEM', TypeID: '21101', MinCount: '1', MaxCount: '1' },
      { ID: '3', GroupID: '7009', Type: 'RIT_ITEM', TypeID: '15001', MinCount: '1', MaxCount: '1' },
      { ID: '4', GroupID: '7001', Type: 'RIT_ASSET', TypeID: '0', MinCount: '1', MaxCount: '1' },
    ],
    [{ ID: '10001001' }, { ID: '21104' }, { ID: '21101' }],
  );
  const equipRow = (over: Partial<Row>): Row => ({
    ID: '1',
    ItemSubType: 'ITS_EQUIP_WEAPON',
    CanSell: 'True',
    SellPrice: '360',
    CanDissolve: 'True',
    DissolveRewardID: '700',
    ...over,
  });
  it('equipmentScrap : vendable / non vendable, sellPrice à 0 quand canSell est faux', () => {
    const unresolved = new Set<string>();
    const noWarn = (line: string): void => {
      throw new Error(line);
    };
    expect(equipmentScrap(equipRow({}), scrapTables, unresolved, noWarn)).toMatchObject({
      canSell: true,
      sellPrice: 360,
      canDissolve: true,
    });
    expect(
      equipmentScrap(
        equipRow({ CanSell: 'False', CanDissolve: 'False' }),
        scrapTables,
        unresolved,
        noWarn,
      ),
    ).toEqual({ canSell: false, sellPrice: 0, canDissolve: false, dissolve: null });
    expect(
      equipmentScrap(equipRow({ DissolveRewardID: '0' }), scrapTables, unresolved, noWarn).dissolve,
    ).toBeNull();
    expect(unresolved.size).toBe(0);
  });

  it('dissolveOf : assets (or min ≠ max) puis groupe statique (min ≠ max), random exclu', () => {
    const scrap = equipmentScrap(equipRow({}), scrapTables, new Set(), () => {});
    expect(scrap.dissolve).toEqual({
      assets: [
        { type: 'AT_GOLD', min: 1000, max: 3000 },
        { type: 'AT_CRYSTAL_FREE', min: 5, max: 5 },
      ],
      items: [
        { id: '21104', min: 5, max: 8 },
        { id: '21101', min: 1, max: 1 },
      ],
    });
  });

  it('dissolveOf : GroupItemID compté RandomGroupID.length fois, ses tirages exclus', () => {
    expect(dissolveOf('701', scrapTables, () => {})).toEqual({
      assets: [],
      items: [{ id: '10001001', min: 3, max: 3 }],
    });
  });

  it('equipmentScrap : DissolveRewardID inconnu → dissolve null, id noté une fois', () => {
    const unresolved = new Set<string>();
    for (const ID of ['1', '2']) {
      const scrap = equipmentScrap(
        equipRow({ ID, DissolveRewardID: '999' }),
        scrapTables,
        unresolved,
        () => {},
      );
      expect(scrap).toMatchObject({ canDissolve: true, dissolve: null });
    }
    expect([...unresolved]).toEqual(['999']);
  });

  it('dissolveOf : jette sur un asset sans ASSET_TYPE et sur un groupe hors RIT_ITEM', () => {
    expect(() => dissolveOf('702', scrapTables, () => {})).toThrow(/Stamina 10/);
    expect(() => dissolveOf('703', scrapTables, () => {})).toThrow(/RIT_ASSET/);
  });

  const optRow = (ID: string, GroupID: string, v: string, f: string | null, max: string): Row => ({
    ID,
    GroupID,
    OptionType: 'IOT_STAT',
    StatType: 'ST_ATK',
    ApplyingType: 'OAT_ADD',
    OptionValue: v,
    ...(f === null ? {} : { OptionFactor: f }),
    OptionMaxValue: max,
  });
  it('reforgeMaxTicks : 1 + (max − base) / pas, sous-stats figées ignorées ; jette sinon', () => {
    const rows = [optRow('1', '105', '30', '30', '180'), optRow('2', '101', '9', '9', '54')];
    const fixed = optRow('3', '12001', '120', null, '120');
    expect(reforgeMaxTicks([...rows, fixed])).toBe(6);
    expect(() => reforgeMaxTicks([])).toThrow(/une valeur unique attendue, trouvé \[\]/);
    expect(() => reforgeMaxTicks([fixed])).toThrow(/trouvé \[\]/);
    expect(() => reforgeMaxTicks([optRow('4', '105', '30', '40', '180')])).toThrow(
      /pas un nombre entier de paliers/,
    );
    expect(() => reforgeMaxTicks([optRow('5', '105', '30', null, '180')])).toThrow(
      /pas un nombre entier de paliers/,
    );
    expect(() => reforgeMaxTicks([...rows, optRow('6', '104', '18', '18', '126')])).toThrow(
      /trouvé \[6, 7\]/,
    );
  });

  const smeltRow = (star: number, n: number): Row => ({
    ID: String(star * 4),
    BasicStar: String(star),
    ItemGrade: 'IG_UNIQUE',
    ...Object.fromEntries(
      Array.from({ length: 9 }, (_, i) => [`MaterialCount${i + 1}`, i < n ? '5' : '0']),
    ),
  });
  const singRow = (ItemSubType: string, EnchantType: string, AddSmeltingCount: string): Row => ({
    ItemSubType,
    EnchantType,
    AddSmeltingCount,
  });
  it('reforgeBudgets : étoile et bonus de Singularité, gardés par ItemSmeltingTemplet', () => {
    const smelting = [1, 2, 3, 4, 5].map((s) => smeltRow(s, s)).concat(smeltRow(6, 9));
    const sing = [
      singRow('ITS_EQUIP_WEAPON', 'SET_ENCHANT', '3'),
      singRow('ITS_EQUIP_SHOES', 'SET_ENCHANT', '3'),
      singRow('ITS_EQUIP_WEAPON', 'SET_EQUIP_ENHANCE', '0'),
    ];
    expect(reforgeBudgets(smelting, sing)).toEqual({
      countByStar: { '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6 },
      ascendedBonus: 3,
    });
    expect(() => reforgeBudgets(smelting, [])).toThrow(/AddSmeltingCount/);
    expect(() =>
      reforgeBudgets(smelting, [...sing, singRow('ITS_EQUIP_ARMOR', 'SET_ENCHANT', '4')]),
    ).toThrow(/trouvé \[3, 4\]/);
    expect(() => reforgeBudgets([...smelting.slice(0, 5), smeltRow(6, 8)], sing)).toThrow(
      /6★ IG_UNIQUE : 8 MaterialCountN non nuls, 9 attendus/,
    );
    expect(() => reforgeBudgets(smelting.slice(1), sing)).toThrow(/1★ IG_UNIQUE : ligne absente/);
    expect(() => reforgeBudgets([...smelting, smeltRow(7, 7)], sing)).toThrow(/étoile 7/);
  });

  const evoRow = (Element: string, BasicStar: string, lv: string, req: string): Row => ({
    ID: `${Element}${BasicStar}${lv}`,
    Element,
    BasicStar,
    EvolutionLevel: lv,
    RequireLevel: req,
  });
  it('evoUnlockLevels : un niveau par palier ; jette sur table vide ou divergence', () => {
    const rows = [
      evoRow('FIRE', '3', '3', '40'),
      evoRow('FIRE', '3', '2', '20'),
      evoRow('WATER', '1', '2', '20'),
    ];
    expect(evoUnlockLevels(rows)).toEqual({ '2': 20, '3': 40 });
    expect(() => evoUnlockLevels([])).toThrow(/vide/);
    expect(() => evoUnlockLevels([...rows, evoRow('DARK', '3', '2', '25')])).toThrow(
      /EvolutionLevel 2.*trouvé \[20, 25\]/,
    );
  });
});

// ---- Chaos (11/12/2026) : chaos-equipment.json relie les pièces aux lignes servies ----
describe.skipIf(!existsSync(resolve('data/generated/solver/chaos-equipment.json')))(
  'solver — chaos-equipment.json : toute référence se résout',
  () => {
    const dir = resolve('data/generated/solver');
    const read = <T>(f: string): T => JSON.parse(readFileSync(resolve(dir, f), 'utf8')) as T;
    // Lu dans chaque `it` : le corps d'un `describe` sauté s'exécute quand même.
    const load = () =>
      read<{
        reactors: Record<string, { slots: string[] }>;
        reactorGroups: Record<string, { id: string }[]>;
        modules: Record<string, { group: string }>;
        prisms: Record<string, { element: string; buffId: string }>;
      }>('chaos-equipment.json');
    const options = optionsData as unknown as Record<string, { st?: string; buffId?: string }>;
    const allBuffs = buffsData as unknown as Record<
      string,
      ({ targetElement?: string; type?: string } | null)[]
    >;

    it('Reactor : chaque emplacement a son groupe, chaque ligne son option, chaque bonus son élément', () => {
      const chaos = load();
      for (const [id, r] of Object.entries(chaos.reactors))
        for (const g of r.slots)
          expect(chaos.reactorGroups[g]?.length, `${id}/${g}`).toBeGreaterThan(0);
      for (const line of Object.values(chaos.reactorGroups).flat()) {
        const o = options[line.id];
        expect(o, line.id).toBeDefined();
        if (o.buffId)
          expect(allBuffs[o.buffId]?.[0]?.targetElement, o.buffId).toMatch(/^CET_[A-Z]+$/);
        else expect(o.st, line.id).toMatch(/^ST_/);
      }
    });

    it('pièces Starter d’avant le 22/12/2026 : options retirées du tirage toujours servies', () => {
      const chaos = load();
      const opts = read<Record<string, { classLimit: string }>>('chaos-module-options.json');
      expect(opts['335001']?.classLimit).toBe('CCT_ATTACKER');
      expect(
        ['30000', '30100', '30200'].map((g) => chaos.reactorGroups[g]?.map((l) => l.id)),
      ).toEqual([['300000'], ['301000'], ['302000']]);
    });

    it('Module : grade (OptionGrade, rang affiché), entier de 1 (SSS) à 10 (E) sur chaque option', () => {
      const opts = read<Record<string, { grade: number }>>('chaos-module-options.json');
      for (const [id, o] of Object.entries(opts)) {
        expect(Number.isInteger(o.grade), id).toBe(true);
        expect(o.grade, id).toBeGreaterThanOrEqual(1);
        expect(o.grade, id).toBeLessThanOrEqual(10);
      }
    });

    it('pièces Chaos : vente et désassemblage présents et cohérents', () => {
      const chaos = load() as unknown as {
        reactors: Record<string, Partial<SolverScrap>>;
        modules: Record<string, Partial<SolverScrap>>;
      };
      for (const [id, p] of [...Object.entries(chaos.reactors), ...Object.entries(chaos.modules)]) {
        expect(typeof p.canSell, id).toBe('boolean');
        expect(typeof p.canDissolve, id).toBe('boolean');
        expect(Number.isInteger(p.sellPrice) && p.sellPrice! >= 0, id).toBe(true);
        if (!p.canSell) expect(p.sellPrice, id).toBe(0);
        if (!p.canDissolve) expect(p.dissolve, id).toBeNull();
      }
    });

    it('Module : chaque groupe a ses effets dans chaos-module-options.json', () => {
      const chaos = load();
      const groups = new Set(
        Object.values(read<Record<string, { group: string }>>('chaos-module-options.json')).map(
          (o) => o.group,
        ),
      );
      for (const [id, m] of Object.entries(chaos.modules))
        expect(groups.has(m.group), id).toBe(true);
    });

    it('Prismes : élément CET_* et buff à 3 niveaux limité à un contenu', () => {
      const chaos = load();
      expect(Object.keys(chaos.prisms).length).toBeGreaterThan(0);
      for (const [id, p] of Object.entries(chaos.prisms)) {
        expect(p.element, id).toMatch(/^CET_[A-Z]+$/);
        expect(allBuffs[p.buffId]?.filter(Boolean).length, p.buffId).toBe(3);
        expect(allBuffs[p.buffId]?.[0]?.type, p.buffId).toMatch(/^BT_STAT_/);
      }
    });
  },
);
