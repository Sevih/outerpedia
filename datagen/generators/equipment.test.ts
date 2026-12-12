/**
 * Tests du générateur equipment — les DEUX registres actés (TODO 17/07) :
 *
 *   1. CŒURS PURS en synthétique : `usedValueKeys` (détecte les placeholders
 *      réellement présents dans un template — pilote quelles valeurs on garde),
 *      `optMode` (OAT_* → mode), `conditionalLabel` (bijection élément de
 *      condition lu par `cetOfValue` + clé `SYS_*` + aplatit les retours ligne) et
 *      `sortByNumericKey`. Aucune table requise.
 *
 *   2. INVARIANTS RÉFÉRENTIELS sur `data/generated/equipment/` committé : chaque
 *      item pointe des pools/passifs/breakLimits/sets qui EXISTENT, chaque EE un
 *      perso réel, chaque famille des membres réels de son slot. Le catalogue
 *      d'équipement est un graphe de références par id — une dérive rend une
 *      carte trouée sans aucun symptôme.
 *
 * La suite tourne SANS `.gamedata` (contrainte CI) : rien ici n'appelle
 * `buildEquipment()` ni `loadTable`.
 */
import { describe, expect, it, vi } from 'vitest';
import weaponData from '../../data/generated/equipment/weapon.json';
import accessoryData from '../../data/generated/equipment/accessory.json';
import helmetData from '../../data/generated/equipment/helmet.json';
import armorData from '../../data/generated/equipment/armor.json';
import glovesData from '../../data/generated/equipment/gloves.json';
import shoesData from '../../data/generated/equipment/shoes.json';
import talismanData from '../../data/generated/equipment/talisman.json';
import eeData from '../../data/generated/equipment/ee.json';
import familiesData from '../../data/generated/equipment/families.json';
import poolsData from '../../data/generated/equipment/pools.json';
import passivesData from '../../data/generated/equipment/passives.json';
import breakLimitsData from '../../data/generated/equipment/breakLimits.json';
import setsData from '../../data/generated/equipment/sets.json';
import charactersData from '../../data/generated/characters.json';
import type { Row } from '../lib/tables';
import { emptyDict, type LangDict } from '../lib/lang';
import {
  conditionalLabel,
  optMode,
  sortByNumericKey,
  usedValueKeys,
  warnMissingPools,
  type ArmorItem,
  type BreakLimit,
  type ExclusiveItem,
  type Family,
  type GameSet,
  type GearItem,
  type Passive,
  type SpecialItem,
} from './equipment';

// ─── 1. Cœurs purs (synthétique) ─────────────────────────────────────────────

describe('optMode — ApplyingType → mode', () => {
  it('mappe OAT_RATE/OAT_ADD, tout le reste → none', () => {
    expect(optMode('OAT_RATE')).toBe('rate');
    expect(optMode('OAT_ADD')).toBe('flat');
    expect(optMode('OAT_NONE')).toBe('none');
    expect(optMode(undefined)).toBe('none');
    expect(optMode('OAT_WHAT')).toBe('none');
  });
});

describe('usedValueKeys — placeholders présents dans un template', () => {
  it('détecte les variantes de chaque clé (Rate1, Turn1, signes)', () => {
    expect(usedValueKeys('[Value]')).toEqual(['value']);
    expect(usedValueKeys('[+Value]')).toEqual(['value']);
    expect(usedValueKeys('[Rate]')).toEqual(['rate']);
    expect(usedValueKeys('[Rate1]')).toEqual(['rate']);
    expect(usedValueKeys('[Turn1]')).toEqual(['turn']);
    expect(usedValueKeys('[Value2]')).toEqual(['value2']);
    expect(usedValueKeys('[Turn2]')).toEqual(['turn2']);
    expect(usedValueKeys('[Value4]')).toEqual(['value4']);
    expect(usedValueKeys('[Value5]')).toEqual(['value5']);
  });

  it('plusieurs placeholders → ordre canonique (value, rate, turn…)', () => {
    expect(usedValueKeys('Deal [Turn] turns of [Value] at [Rate]')).toEqual([
      'value',
      'rate',
      'turn',
    ]);
  });

  it('template sans placeholder → aucune clé (`[Value2]` ne déclenche pas `value`)', () => {
    expect(usedValueKeys('A plain description.')).toEqual([]);
    expect(usedValueKeys('[Value2]')).not.toContain('value');
  });
});

describe('conditionalLabel — libellé de buff conditionnel par élément', () => {
  const sys = (o: Record<string, string>): Map<string, LangDict> =>
    new Map(Object.entries(o).map(([k, en]) => [k, { ...emptyDict(), en }]));

  it('résout SYS_<Type>_<scope>_<élément> et aplatit les retours ligne', () => {
    const system = sys({ SYS_BT_DMG_REDUCE_TARGET_FIRE: 'Reduced DMG\\nTaken vs Fire' });
    const b: Row = {
      BuffConditionType: 'TARGET_ELEMENT',
      BuffConditionValue: '2',
      Type: 'BT_DMG_REDUCE',
    };
    expect(conditionalLabel(system, b, 'bid')?.en).toBe('Reduced DMG Taken vs Fire');
  });

  it('cetOfValue : la valeur de condition mappe le bon élément (0→EARTH)', () => {
    const system = sys({ SYS_BT_DMG_REDUCE_OWNER_EARTH: 'Reduced DMG Taken vs Earth' });
    const b: Row = {
      BuffConditionType: 'OWNER_ELEMENT',
      BuffConditionValue: '0',
      Type: 'BT_DMG_REDUCE',
    };
    expect(conditionalLabel(system, b, 'bid')?.en).toBe('Reduced DMG Taken vs Earth');
  });

  it('buff absent ou condition non élémentaire → undefined', () => {
    expect(conditionalLabel(new Map(), undefined, 'bid')).toBeUndefined();
    const b: Row = { BuffConditionType: 'OWNER_HAS_BUFF', Type: 'BT_DMG_REDUCE' };
    expect(conditionalLabel(new Map(), b, 'bid')).toBeUndefined();
  });
});

describe('warnMissingPools — groupe de main absent d’ItemOptionTemplet', () => {
  it('avertit pour chaque groupe absent, avec les pièces qui le citent, sans jeter', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const refs = new Map([
      ['24', ['641', '999']],
      ['1504', ['641']],
    ]);
    expect(() => warnMissingPools(refs, (g) => g === '24')).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/1504.*641/);
    warn.mockRestore();
  });

  it('donnée émise : les groupes avertis sont exactement les pools vides de pools.json', () => {
    const pools = poolsData as unknown as Record<string, unknown[]>;
    const refs = new Map<string, string[]>();
    const tables = [weaponData, accessoryData, helmetData, armorData, glovesData, shoesData];
    for (const t of [...tables, talismanData, eeData] as unknown as Record<
      string,
      { main?: string[]; options?: string[]; sub?: string | null }
    >[])
      for (const [id, it] of Object.entries(t))
        for (const g of [...(it.main ?? it.options ?? []), ...(it.sub ? [it.sub] : [])])
          refs.set(g, [...(refs.get(g) ?? []), id]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    warnMissingPools(refs, (g) => (pools[g] ?? []).length > 0);
    const warned = warn.mock.calls.map((c) => String(c[0]).match(/groupe d'option (\d+)/)?.[1]);
    warn.mockRestore();
    const empty = [...refs.keys()].filter((g) => !(pools[g] ?? []).length);
    expect(warned.sort()).toEqual(empty.sort());
    expect(empty).toContain(
      (weaponData as unknown as Record<string, { main: string[] }>)['641'].main[1],
    );
  });
});

describe('sortByNumericKey — tri numérique des clés', () => {
  it('ordonne par valeur numérique, pas lexicographiquement', () => {
    const sorted = sortByNumericKey({ '10': 'a', '2': 'b', '1': 'c' });
    expect(Object.keys(sorted)).toEqual(['1', '2', '10']);
  });
});

// ─── 2. Invariants sur la donnée committée ───────────────────────────────────

const pools = poolsData as unknown as Record<string, unknown>;
const passives = passivesData as unknown as Record<string, Passive>;
const breakLimits = breakLimitsData as unknown as Record<string, BreakLimit>;
const sets = setsData as unknown as Record<string, GameSet>;
const families = familiesData as unknown as Record<string, Family[]>;
const characterIds = new Set(Object.keys(charactersData as Record<string, unknown>));

const poolIds = new Set(Object.keys(pools));
const passiveIds = new Set(Object.keys(passives));
const breakLimitIds = new Set(Object.keys(breakLimits));
const setIds = new Set(Object.keys(sets));

type AnyItem = Partial<GearItem & ArmorItem & SpecialItem & ExclusiveItem>;
const SLOTS: Record<string, Record<string, AnyItem>> = {
  weapon: weaponData as unknown as Record<string, AnyItem>,
  accessory: accessoryData as unknown as Record<string, AnyItem>,
  helmet: helmetData as unknown as Record<string, AnyItem>,
  armor: armorData as unknown as Record<string, AnyItem>,
  gloves: glovesData as unknown as Record<string, AnyItem>,
  shoes: shoesData as unknown as Record<string, AnyItem>,
  talisman: talismanData as unknown as Record<string, AnyItem>,
  ee: eeData as unknown as Record<string, AnyItem>,
};

describe('equipment — catalogues transverses non vides', () => {
  it('pools et passives peuplés', () => {
    expect(poolIds.size).toBeGreaterThan(0);
    expect(passiveIds.size).toBeGreaterThan(0);
  });

  it('chaque passif : `values` parallèle à `levels`', () => {
    // NB : `buff` peut être VIDE — 3 Unique Options sont purement descriptives
    // (ex. « Fatal's Exclusive Equipment » = « +30% Critical Damage » en dur,
    // sans BuffTemplet) → values=levels=0. C'est le parallélisme values↔levels
    // qui doit tenir, pas la présence d'un buff.
    const bad: string[] = [];
    for (const [id, p] of Object.entries(passives)) {
      if (p.values.length !== p.levels.length)
        bad.push(`${id} : ${p.values.length} values ≠ ${p.levels.length} levels`);
    }
    expect(bad).toEqual([]);
  });

  it('chaque breakLimit : 4 facteurs et 4 prix', () => {
    const bad: string[] = [];
    for (const [id, b] of Object.entries(breakLimits)) {
      if (b.factors.length !== 4 || b.prices.length !== 4) bad.push(id);
    }
    expect(bad).toEqual([]);
  });
});

describe('equipment — références des items résolvent', () => {
  it('main/sub/options → pools ; passives → passives ; breakLimit → breakLimits ; set → sets', () => {
    const bad: string[] = [];
    for (const [slot, table] of Object.entries(SLOTS)) {
      for (const [id, it] of Object.entries(table)) {
        for (const g of [...(it.main ?? []), ...(it.options ?? []), it.sub].filter(
          (x): x is string => Boolean(x),
        )) {
          if (!poolIds.has(g)) bad.push(`${slot}/${id} : pool ${g} absent`);
        }
        for (const p of it.passives ?? []) {
          if (!passiveIds.has(p.id)) bad.push(`${slot}/${id} : passif ${p.id} absent`);
        }
        if (it.breakLimit && !breakLimitIds.has(it.breakLimit))
          bad.push(`${slot}/${id} : breakLimit ${it.breakLimit} absent`);
        if (it.set && !setIds.has(it.set)) bad.push(`${slot}/${id} : set ${it.set} absent`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('chaque EE cible un personnage réel', () => {
    const bad: string[] = [];
    for (const [id, it] of Object.entries(SLOTS.ee)) {
      if (it.character && !characterIds.has(it.character)) bad.push(`${id} → ${it.character}`);
    }
    expect(bad).toEqual([]);
  });
});

describe('equipment — familles', () => {
  it('id = plus petit membre, topId ∈ membres, membres réels du slot, ids triés', () => {
    const bad: string[] = [];
    for (const [slot, fams] of Object.entries(families)) {
      const table = SLOTS[slot];
      const ids = new Set(Object.keys(table));
      for (const f of fams) {
        if (f.id !== f.ids[0]) bad.push(`${slot}/${f.id} : id ≠ ids[0]`);
        if (!f.ids.includes(f.topId)) bad.push(`${slot}/${f.id} : topId ${f.topId} hors membres`);
        const numeric = f.ids.map(Number);
        if ([...numeric].sort((a, b) => a - b).join() !== numeric.join())
          bad.push(`${slot}/${f.id} : membres non triés`);
        for (const id of f.ids) if (!ids.has(id)) bad.push(`${slot}/${f.id} : membre ${id} absent`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe('equipment — palier 2★ L/T renommé (typo de NameID du jeu)', () => {
  // Le jeu numérote mal les clés de nom des huit accessoires uniques L/T au 2★
  // (`_2_8.._2_15` = les clés des accessoires CLASSIQUES) — le générateur répare
  // via l'UniqueOptionID partagé de la série (cf. MISNAMED_LD_2STAR). Ces cas
  // gèlent la réparation : sans elle, « Resurrection Token » (healer) affiche
  // AUSSI ranger (constat Sevih en jeu : mono-classe) et les familles L/T ont
  // un trou à 2★.
  const acc = SLOTS.accessory;
  const fams = families.accessory;
  const famOf = (id: string) => fams.find((f) => f.ids.includes(id));

  it('1185 est Physical Exorcism 2★ (pas « Resurrection Token »)', () => {
    expect(acc['1185']?.name?.en).toBe('Physical Exorcism');
    expect(famOf('1185')?.id).toBe('1035');
  });

  it('les 4 familles classiques polluées sont redevenues MONO-classe', () => {
    const expected: Record<string, string> = {
      '1017': 'ranger', // Combination Simulator
      '1019': 'healer', // Resurrection Token
      '1022': 'ranger', // Clear Mind
      '1024': 'healer', // Saint's Ring
    };
    for (const [famId, cls] of Object.entries(expected)) {
      const f = fams.find((x) => x.id === famId)!;
      expect(f.classLimits).toEqual([cls]);
    }
  });

  it('les 8 familles L/T retrouvent leur palier 2★ (échelle 1..6 complète)', () => {
    for (const famId of ['1033', '1034', '1035', '1036', '1037', '1038', '1039', '1040']) {
      const f = fams.find((x) => x.id === famId)!;
      expect(f.stars).toEqual([1, 2, 3, 4, 5, 6]);
    }
  });
});

describe('equipment — familles multi-classes ÉPINGLÉES (garde anti-contamination)', () => {
  // Le regroupement en familles se fait PAR NOM (seule jointure que la donnée du
  // jeu offre : aucun FamilyID, le lien 1★→6★ n'existe que par le nom). Revers :
  // une ligne au nom corrompu rejoint la famille d'un AUTRE item — c'est le bug
  // des jumelles L/T 2★. Cet invariant fait sonner toute contamination : les
  // familles multi-classes légitimes sont EXACTEMENT les 4 sets irregular à
  // 5 variantes (un objet par classe, design du jeu). Une famille qui gagne une
  // classe de plus (typo du jeu, nouveau lot mal nommé) casse ce test — un
  // humain tranche alors (nouveau set irregular ? → mettre à jour la liste).
  it('seules les 4 familles irregular (Briareos/Gorgon ×2) sont multi-classes, à 5 classes', () => {
    const multi: string[] = [];
    for (const [slot, fams] of Object.entries(families)) {
      for (const f of fams) {
        if (f.classLimits.length > 1) {
          multi.push(`${slot}/${f.id}`);
          expect(f.classLimits, `${slot}/${f.id}`).toHaveLength(5);
        }
      }
    }
    expect(multi.sort()).toEqual(['accessory/1793', 'accessory/1798', 'weapon/781', 'weapon/786']);
  });
});
