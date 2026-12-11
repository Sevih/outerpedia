/**
 * Chaos Rift et Regional Resonance du Very Hard (ajouts 1.4.23, 10/12/2026) :
 * `chaos-rift.json`, `very-hard.json` et leur glossaire de buffs.
 *
 * 1. `contentBuffOf` sur des lignes inventées (tourne partout).
 * 2. Les générateurs rejoints aux tables du jeu (`.gamedata` requis) : la
 *    structure que le client lit (3 vagues à 2, 2 et 1 choix, tiers 201-210,
 *    cibles de la Resonance) et les jointures vers `encounters.json`.
 * 3. Les fichiers committés, sautés tant que la promotion n'a pas eu lieu.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import encountersData from '../../data/generated/encounters.json';
import { contentBuffOf } from '../lib/content-buffs';
import { indexBy, loadTable, tablesStamp } from '../lib/tables';
import { buildChaosRift, chaosRiftRewardIds, type ChaosRiftFile } from './chaos-rift';
import { AREA_BUFF_TARGETS, buildVeryHard, type VeryHardFile } from './very-hard';

const LANGS = ['en', 'jp', 'kr', 'zh', 'fr', 'es'] as const;
const encounters = encountersData as unknown as Record<
  string,
  {
    mode?: string;
    monsters?: { id: string; role: string }[];
    ranks?: { stage?: number; level?: number; adv?: Record<string, number> }[];
  }
>;
const fullText = (d: Record<string, string>): boolean => LANGS.every((l) => !!d[l]);

describe('contentBuffOf — glossaire des buffs de contenu', () => {
  it('buff de stat passif : slug, mode, valeur, affichage signé, sans déclencheur', () => {
    expect(
      contentBuffOf('x', [
        {
          BuffID: 'x',
          Level: '1',
          Type: 'BT_STAT',
          StatType: 'ST_DMG_BOOST',
          ApplyingType: 'OAT_ADD',
          Value: '3000',
          IsIgnoreInterruption: 'True',
          BuffCreateType: 'PASSIVE',
          CallerSkillType: 'SKT_ALL',
        },
      ]),
    ).toEqual({
      type: 'BT_STAT',
      stat: 'damage_boost',
      applying: 'add',
      value: 3000,
      display: '+300%',
      irremovable: true,
    });
  });

  it('buff déclenché : moment de pose et skills, pas d’affichage sans stat', () => {
    expect(
      contentBuffOf('y', [
        {
          BuffID: 'y',
          Level: '1',
          Type: 'BT_ACTION_GAUGE',
          StatType: 'ST_NONE',
          ApplyingType: 'OAT_RATE',
          Value: '300',
          BuffCreateType: 'SKILL_FINISH',
          CallerSkillType: 'SKT_ULTIMATE,SKT_SECOND',
        },
      ]),
    ).toEqual({
      type: 'BT_ACTION_GAUGE',
      applying: 'rate',
      value: 300,
      trigger: { create: 'SKILL_FINISH', skills: ['SKT_ULTIMATE', 'SKT_SECOND'] },
    });
  });

  it('passif limité à certains skills : déclencheur PASSIVE gardé', () => {
    const b = contentBuffOf('z', [
      {
        BuffID: 'z',
        Level: '1',
        Type: 'BT_KILL_UNDER_HP_RATE',
        BuffCreateType: 'PASSIVE',
        CallerSkillType: 'SKT_RAGE_FINISH1,SKT_RAGE_FINISH2',
      },
    ]);
    expect(b.trigger).toEqual({
      create: 'PASSIVE',
      skills: ['SKT_RAGE_FINISH1', 'SKT_RAGE_FINISH2'],
    });
  });

  it('buff absent : lève, jamais d’entrée vide', () => {
    expect(() => contentBuffOf('absent', undefined)).toThrow(/absent/);
  });
});

const HAS_TABLES = !tablesStamp([
  'ChaosDungeonTemplet',
  'ChaosDungeonLevelTemplet',
  'ChaosBossBuffTemplet',
  'AreaBuffTemplet',
]).includes('absent');

/** Invariants communs : version générée ou committée. */
function checkChaosRift(c: ChaosRiftFile): void {
  expect(fullText(c.title)).toBe(true);
  for (const m of [c.modes.normal, c.modes.depths]) {
    expect(m.pool.length, m.id).toBeGreaterThan(0);
    for (const p of m.pool) expect(c.groups[p.group], p.group).toBeDefined();
  }
  // Pools disjoints : un groupe appartient à un seul mode.
  const normal = new Set(c.modes.normal.pool.map((p) => p.group));
  expect(c.modes.depths.pool.some((p) => normal.has(p.group))).toBe(false);
  for (const [gid, g] of Object.entries(c.groups)) {
    expect(
      g.waves.map((w) => w.wave),
      gid,
    ).toEqual([1, 2, 3]);
    for (const w of g.waves)
      for (const ch of w.choices) {
        expect(encounters[ch.dungeon]?.mode, `${gid}/${ch.id}`).toBe('chaos_rift');
        expect(ch.bossBuffCount).toBeLessThanOrEqual(c.bossBuffs.length);
        expect(c.dungeons[ch.dungeon], `${gid}/${ch.id}`).toBeDefined();
      }
  }
  for (const [id, d] of Object.entries(c.dungeons)) {
    expect(encounters[id]?.mode, id).toBe('chaos_rift');
    for (const r of d.restrictions) expect(fullText(r.desc), id).toBe(true);
  }
  expect(c.tiers.map((t) => t.tier)).toEqual(c.tiers.map((_, i) => i + 1));
  for (const t of c.tiers) {
    expect(t.monsterLevel, `tier ${t.tier}`).toBe(200 + t.tier);
    expect(t.buffs.length).toBeGreaterThan(0);
    for (const b of t.buffs) expect(c.buffs[b], b).toBeDefined();
    for (const d of t.desc) expect(fullText(d), `tier ${t.tier}`).toBe(true);
  }
  for (const b of c.bossBuffs) {
    expect(c.buffs[b.buff], b.buff).toBeDefined();
    expect(fullText(b.desc), b.id).toBe(true);
    expect(b.icon).toMatch(/^CM_Chaos_Lift_Buff_Icon_/);
  }
  expect(fullText(c.rules.buyAssetName)).toBe(true);
}

/**
 * ÉCARTS CONNUS des tables du jeu (revue R-004) : texte et buff ne disent pas
 * la même chose. Figés ici : si le jeu corrige l'un ou l'autre, ce test casse
 * et l'en-tête de `chaos-rift.ts` (et la fiche datagen) sont à revoir.
 */
function checkKnownMismatches(c: ChaosRiftFile): void {
  const byId = new Map(c.bossBuffs.map((b) => [b.id, b]));
  const eff = (id: string) => {
    const b = byId.get(id)!;
    return { buff: b.buff, text: b.desc.en, ...c.buffs[b.buff] };
  };
  // 3 : texte « Damage Dealt », buff de réduction de dégâts.
  expect(eff('3')).toMatchObject({
    buff: 'chaos_random_dmg_reduce',
    stat: 'dmg_reduce',
    value: 500,
  });
  expect(eff('3').text).toMatch(/^Boss Damage Dealt .*\+50%/);
  // 4 : texte « Damage Reduction », buff de bonus de dégâts.
  expect(eff('4')).toMatchObject({ buff: 'chaos_random_dmg_up', stat: 'damage_boost', value: 500 });
  expect(eff('4').text).toMatch(/^Boss Damage Reduction .*\+50%/);
  // 5 : texte « +10% », buff à 50 ‰ (+5 %).
  expect(eff('5')).toMatchObject({
    buff: 'chaos_random_speed_up',
    stat: 'speed',
    value: 50,
    display: '+5%',
  });
  expect(eff('5').text).toMatch(/^Boss Speed .*\+10%/);
}

function checkVeryHard(v: VeryHardFile): void {
  expect(fullText(v.title)).toBe(true);
  const areas = Object.values(v.areas);
  expect(areas.map((a) => a.episode).sort((a, b) => a - b)).toEqual(areas.map((_, i) => i + 1));
  for (const [id, a] of Object.entries(v.areas)) {
    expect(fullText(a.name), id).toBe(true);
    for (const b of a.buffs) {
      expect(v.buffs[b.buff], b.buff).toBeDefined();
      expect(fullText(b.desc), b.buff).toBe(true);
    }
    for (const s of a.stages) {
      const e = encounters[s.dungeon];
      expect(e?.mode, s.dungeon).toBe('origin_very_hard');
      // Un monstre touché est un boss de la rencontre (jamais un renfort).
      for (const m of s.buffed)
        expect(
          e?.monsters?.some((x) => x.id === m && x.role === 'boss'),
          `${s.dungeon}:${m}`,
        ).toBe(true);
    }
  }
}

describe.skipIf(!HAS_TABLES)('chaos-rift — rejoint aux tables du jeu', () => {
  // Construit dans beforeAll : sans .gamedata, le corps du describe est collecté quand même.
  let c: ChaosRiftFile;
  beforeAll(() => {
    c = buildChaosRift();
  });

  it('forme et jointures', () => checkChaosRift(c));

  it('écarts connus texte / buff des effets de boss 3, 4 et 5 (R-004)', () =>
    checkKnownMismatches(c));

  it('structure du client : 50 groupes par mode, vagues à 2, 2 et 1 choix', () => {
    expect(c.modes.normal.pool).toHaveLength(50);
    expect(c.modes.depths.pool).toHaveLength(50);
    // LevelSelectCount n'est pas lu par le client : pas de champ (revue R-005).
    expect(c.modes.normal).not.toHaveProperty('tierSelect');
    expect(c.modes.depths).not.toHaveProperty('tierSelect');
    for (const g of Object.values(c.groups))
      expect(g.waves.map((w) => w.choices.length)).toEqual([2, 2, 1]);
  });

  it('obligation d’élément : 2 héros de l’élément, un par donjon', () => {
    const want: Record<string, string> = {
      '76000101': 'water',
      '76000102': 'water',
      '76000103': 'fire',
      '76000104': 'earth',
      '76000105': 'fire',
      '76000106': 'water',
      '76000107': 'light',
      '76000108': 'earth',
      '76000109': 'light',
      '76000110': 'dark',
      '76000111': 'dark',
    };
    expect(Object.keys(c.dungeons)).toEqual(Object.keys(want));
    for (const [id, el] of Object.entries(want))
      expect(
        c.dungeons[id].restrictions.map(({ type, subType, count }) => ({ type, subType, count })),
        id,
      ).toEqual([{ type: 'element', subType: el, count: 2 }]);
  });

  it('tiers : adv et buffs du tier 10 tels que la table les donne', () => {
    const t10 = c.tiers[9];
    expect(t10).toMatchObject({ tier: 10, monsterLevel: 210, rewardRatio: 1500 });
    expect(t10.adv).toEqual({ atk: 200, def: 50, hp: 400, spd: 100 });
    expect(c.buffs['chaos_lift_dmg_up_10']).toMatchObject({ stat: 'damage_boost', value: 4000 });
    expect(c.buffs['chaos_lift_resist_up10']).toMatchObject({
      stat: 'buff_resist',
      display: '+20%',
    });
  });

  it('15 effets de boss, règles d’entrée et des Depths', () => {
    expect(c.bossBuffs).toHaveLength(15);
    expect(c.rules).toMatchObject({
      reset: 'daily',
      dailyEntries: 1,
      buyableEntries: 1,
      buyAsset: '2',
      buyCost: 250,
      characterUses: 2,
      tierUnlockAhead: 1,
      depthsGauge: 10,
      depthsRerolls: 3,
    });
  });

  it('chaque récompense citée est listée pour reward-tables', () => {
    const ids = new Set(chaosRiftRewardIds());
    for (const g of Object.values(c.groups))
      for (const w of g.waves)
        for (const ch of w.choices) if (ch.reward) expect(ids.has(ch.reward)).toBe(true);
    for (const m of [c.modes.normal, c.modes.depths]) {
      if (m.clearReward) expect(ids.has(m.clearReward)).toBe(true);
      if (m.staticReward) expect(ids.has(m.staticReward.reward)).toBe(true);
    }
  });
});

describe.skipIf(!HAS_TABLES)('very-hard — rejoint aux tables du jeu', () => {
  let v: VeryHardFile;
  beforeAll(() => {
    v = buildVeryHard();
  });

  it('forme et jointures', () => checkVeryHard(v));

  it('10 zones, 3 buffs chacune, 51 stages, un boss touché par stage', () => {
    const areas = Object.values(v.areas);
    expect(areas).toHaveLength(10);
    for (const a of areas) expect(a.buffs).toHaveLength(3);
    const stages = areas.flatMap((a) => a.stages);
    expect(stages).toHaveLength(51);
    for (const s of stages) expect(s.buffed.length, s.dungeon).toBeGreaterThan(0);
  });

  it('seuls les types de CreateAreaBuff sont touchés (jamais CT_NAMED_MONSTER)', () => {
    const monsters = indexBy(loadTable('MonsterTemplet'));
    const allowed = new Set<string>(AREA_BUFF_TARGETS);
    for (const a of Object.values(v.areas))
      for (const s of a.stages)
        for (const m of s.buffed) expect(allowed.has(monsters.get(m)?.Type ?? ''), m).toBe(true);
  });
});

const generated = (f: string): string => resolve('data/generated', f);
const readGenerated = <T>(f: string): T => JSON.parse(readFileSync(generated(f), 'utf8')) as T;

describe.skipIf(!existsSync(generated('chaos-rift.json')))('chaos-rift.json committé', () => {
  it('forme et jointures', () => checkChaosRift(readGenerated<ChaosRiftFile>('chaos-rift.json')));
  it('écarts connus des effets de boss (R-004)', () =>
    checkKnownMismatches(readGenerated<ChaosRiftFile>('chaos-rift.json')));

  it('chaque donjon chaos_rift porte un palier par tier, égal à tiers[] (niveau, adv)', () => {
    const c = readGenerated<ChaosRiftFile>('chaos-rift.json');
    const want = c.tiers.map((t) => ({
      stage: t.tier,
      level: t.monsterLevel,
      ...(Object.keys(t.adv).length ? { adv: t.adv } : {}),
    }));
    const chaos = Object.entries(encounters).filter(([, d]) => d.mode === 'chaos_rift');
    expect(chaos).toHaveLength(11);
    for (const [id, d] of chaos) expect(d.ranks, id).toEqual(want);
    // Chaque donjon proposé par un groupe est l'un d'eux.
    for (const g of Object.values(c.groups))
      for (const w of g.waves)
        for (const ch of w.choices) expect(encounters[ch.dungeon]?.ranks, ch.dungeon).toEqual(want);
  });
});

describe.skipIf(!existsSync(generated('very-hard.json')))('very-hard.json committé', () => {
  it('forme et jointures', () => checkVeryHard(readGenerated<VeryHardFile>('very-hard.json')));
});
