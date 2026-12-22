/**
 * `kitPen` / `eePen` et `kitDmg` / `eeDmg` contre le MOTEUR du calculateur du site :
 * pour chaque héros, un lecteur du champ (ce que fait gear-solver) et
 * `resolveKitPassives` / `resolveGearPassives` doivent donner le même bonus par
 * attaque, boss ou non, avec et sans conditions remplies.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import buffsData from '../../data/generated/damage/buffs.json';
import charactersData from '../../data/generated/damage/characters.json';
import equipmentData from '../../data/generated/damage/equipment.json';
import growthData from '../../data/generated/damage/growth.json';
import {
  resolveGearPassives,
  resolveKitPassives,
  type GearPassivesInfo,
} from '../../src/lib/damage/gear';
import type { DamageData } from '../../src/lib/damage/inputs';
import { Element } from '../../src/lib/damage/types';
import type { Row } from '../lib/tables';
import type { Advantage } from './solver-launch-dmg';
import {
  kitPenOf,
  launchPenOf,
  type EePen,
  type KitPen,
  type LaunchSkill,
} from './solver-launch-pen';
import type { DamageSkill } from '../damage/characters';

const data = {
  characters: charactersData,
  growth: growthData,
  buffs: buffsData,
  equipment: equipmentData,
} as unknown as DamageData;

type Hero = {
  kitPen?: KitPen[];
  eePen?: EePen[];
  kitDmg?: KitPen[];
  eeDmg?: EePen[];
  advantage?: Advantage[];
  teamPassives?: { from: string; effect: string; value: number; inSheet?: true }[];
};
const load = (path: string): Record<string, Hero> | undefined => {
  if (!existsSync(resolve(path))) return undefined;
  const all = JSON.parse(readFileSync(resolve(path), 'utf8')) as Record<string, Hero>;
  return Object.values(all).some((h) => h.advantage) ? all : undefined;
};
// Le build local tient lieu de fichier committé jusqu'à la promotion des champs.
const heroes =
  load('data/generated/solver/characters.json') ?? load('data/extracted/solver/characters.json');

const SKILLS: Record<LaunchSkill, string> = {
  S1: 'SKT_FIRST',
  S2: 'SKT_SECOND',
  S3: 'SKT_ULTIMATE',
  B1: 'SKT_BURST_1',
  B2: 'SKT_BURST_2',
  B3: 'SKT_BURST_3',
};
const CLASSES = ['CCT_ATTACKER', 'CCT_PRIEST'];
const ELEMENTS = Object.entries(Element).map(([name, value]) => ({
  key: `CET_${name.toUpperCase()}`,
  value,
}));
/** Feu > Terre > Eau > Feu ; Lumière et Ténèbres se dominent l'une l'autre. */
const BEATS: Record<string, string> = {
  CET_FIRE: 'CET_EARTH',
  CET_EARTH: 'CET_WATER',
  CET_WATER: 'CET_FIRE',
  CET_LIGHT: 'CET_DARK',
  CET_DARK: 'CET_LIGHT',
};

interface Scenario {
  boss: boolean;
  class: string;
  element: (typeof ELEMENTS)[number];
  declared: boolean;
}

function read(pens: KitPen[], element: string, skill: LaunchSkill, s: Scenario): number {
  const best = new Map<string, number>();
  for (const p of pens) {
    if (p.skills && !p.skills.includes(skill)) continue;
    // Compté par allié ou ennemi manquant : témoins dans solver-attack-context.test.ts.
    if (p.per) continue;
    const t = p.target ?? {};
    if (t.boss !== undefined && t.boss !== s.boss) continue;
    if (t.class !== undefined && t.class !== s.class) continue;
    if (t.element !== undefined && t.element !== s.element.key) continue;
    if (t.weak && BEATS[element] !== s.element.key) continue;
    if ((p.state || t.singularity || t.irregular) && !s.declared) continue;
    // Une seule entrée par id, la plus forte ; un malus (valeur négative) reste.
    best.set(p.id, Math.max(best.get(p.id) ?? -Infinity, p.value));
  }
  return [...best.values()].reduce((a, b) => a + b, 0);
}

/**
 * Écarts connus du moteur (signalés au site le 20/12/2026), tenus hors de la
 * comparaison des deux côtés : il ne lit pas les enfants d'un `BT_GROUP`, et prend
 * `TARGET_IS_BOSS` à 0 (« pas un boss ») pour « est un boss ».
 */
const GAPS = new Set([
  ...Object.values(buffsData.groups).flatMap((g) => g.buffIds),
  ...Object.entries(data.buffs.buffs)
    .filter(([, rows]) =>
      rows.some((b) => b.conditionType === 'TARGET_IS_BOSS' && !b.conditionValue),
    )
    .map(([id]) => id),
]);

const isPen = (b: Entry['buff']): boolean =>
  b.type === 'BT_STAT' && b.stat === 'ST_PIERCE_POWER_RATE';
const isAdvantage = (b: Entry['buff']): boolean => b.type === 'BT_DMG_ELEMENT_SUPERIORITY';
const isDmg =
  (boss: boolean) =>
  (b: Entry['buff']): boolean =>
    (b.type === 'BT_STAT' && b.stat === 'ST_DMG_BOOST') ||
    b.type === 'BT_DMG' ||
    (b.type === 'BT_DMG_TO_BOSS' && boss);

/** Ids posés à l'ÉQUIPE en permanence : `teamPassives`, jamais `kitDmg`. */
const TEAM = new Set(
  Object.entries(data.buffs.buffs)
    .filter(([, rows]) =>
      rows.some((b) => b.targetType?.startsWith('MY_TEAM') && b.createType?.startsWith('PASSIVE')),
    )
    .map(([id]) => id),
);

type Entry = GearPassivesInfo['entries'][number];
function engine(
  info: GearPassivesInfo,
  skill: LaunchSkill,
  is: (b: Entry['buff']) => boolean,
  skip: ReadonlySet<string> = new Set(),
): number {
  return info.entries
    .filter(
      (e) =>
        e.active &&
        !GAPS.has(e.buffId) &&
        e.side === 'attacker' &&
        !skip.has(e.buffId) &&
        // Ligne principale de l'EE : servie par options.json et buffs.json.
        !e.buffId.startsWith('BID_CEQUIP_MAIN_') &&
        is(e.buff) &&
        (!e.callers || e.callers.includes(SKILLS[skill])),
    )
    .reduce((sum, e) => sum + (isAdvantage(e.buff) ? 1 : (e.buff.value ?? 0)), 0);
}

describe.skipIf(!heroes)('kitPen, eePen, kitDmg, eeDmg — parité avec le calculateur', () => {
  const declared = new Set(Object.keys(data.buffs.buffs));
  const compared = Object.entries(heroes ?? {}).filter(([id]) => data.characters.characters[id]);
  const seen = { kitPen: 0, eePen: 0, kitDmg: 0, eeDmg: 0, advantage: 0 };
  let done = 0;

  // Un test PAR héros : tous dans un seul, la boucle dépassait le délai sous charge.
  it.each(compared.map(([id, hero]) => ({ id, hero })))(
    'même bonus par attaque que le moteur : $id',
    ({ id, hero }) => {
      const char = data.characters.characters[id];
      const bad: string[] = [];
      const own = ELEMENTS.find((e) => e.key === char.element)!.value;
      for (const boss of [true, false])
        for (const element of ELEMENTS)
          for (const cls of CLASSES)
            for (const all of [true, false]) {
              const s: Scenario = { boss, class: cls, element, declared: all };
              const met = all ? declared : undefined;
              const fight = { isBoss: boss, class: cls };
              const kit = resolveKitPassives(
                char as Parameters<typeof resolveKitPassives>[0],
                9,
                data.characters.skills as unknown as Parameters<typeof resolveKitPassives>[2],
                data.growth.transcend,
                data.buffs,
                own,
                element.value,
                {},
                met,
                fight,
              );
              const ee = resolveGearPassives(
                id,
                { ee: { enchant: 10 } },
                data.equipment!,
                data.buffs,
                own,
                element.value,
                met,
                fight,
              );
              for (const skill of Object.keys(SKILLS) as LaunchSkill[])
                for (const [what, pens, want] of [
                  ['kitPen', hero.kitPen ?? [], engine(kit, skill, isPen)],
                  ['eePen', hero.eePen ?? [], engine(ee, skill, isPen)],
                  ['kitDmg', hero.kitDmg ?? [], engine(kit, skill, isDmg(boss), TEAM)],
                  ['eeDmg', hero.eeDmg ?? [], engine(ee, skill, isDmg(boss), TEAM)],
                  [
                    'advantage',
                    (hero.advantage ?? []).map((a) => ({ ...a, value: 1 })),
                    engine(kit, skill, isAdvantage),
                  ],
                ] as const) {
                  const got = read(
                    pens.filter((p) => !GAPS.has(p.id)),
                    char.element,
                    skill,
                    s,
                  );
                  if (want) seen[what]++;
                  if (got !== want)
                    bad.push(
                      `${id} ${what} ${skill} boss=${boss} ${element.key} ${cls} déclaré=${all} : champ ${got}, moteur ${want}`,
                    );
                }
            }
      done++;
      expect(bad.slice(0, 10)).toEqual([]);
    },
    // Un héros prend moins d'une seconde au calme, jusqu'à 22 s machine saturée.
    60_000,
  );

  it('la comparaison a bien porté sur les cinq champs', ({ skip }) => {
    // Un seul héros choisi par `-t` : le compte ne veut rien dire.
    if (done < compared.length) skip();
    for (const n of Object.values(seen)) expect(n).toBeGreaterThan(500);
  });

  it('kitDmg / eeDmg ne reprennent ni teamPassives ni une stat convertie en dégâts', () => {
    const bad: string[] = [];
    for (const [id, hero] of Object.entries(heroes!))
      for (const d of [...(hero.kitDmg ?? []), ...(hero.eeDmg ?? [])])
        for (const b of data.buffs.buffs[d.id]) {
          // Les deux autres champs ne portent pas d'id : leurs lignes se
          // reconnaissent à leur cible et à leur type.
          if (TEAM.has(d.id) || b.targetType !== 'ME') bad.push(`${id} ${d.id} : donné à l'équipe`);
          // `BT_STACK_STAT` : DMG Increase par stack (`per: 'own_stack'`), pas une conversion.
          if (/_STAT$/.test(b.type) && b.type !== 'BT_STAT' && d.per !== 'own_stack')
            bad.push(`${id} ${d.id} : ${b.type}`);
          if (b.type === 'BT_STAT_PREMIUM') bad.push(`${id} ${d.id} : déjà sur la fiche`);
        }
    expect(bad).toEqual([]);
    // L'EE d'Ame sert toute l'équipe, lui compris : compté là, et là seulement.
    expect(heroes!['2000110'].teamPassives).toContainEqual(
      expect.objectContaining({ from: 'ee', effect: 'dmg_boss', value: 500 }),
    );
    expect(heroes!['2000110'].eeDmg).toBeUndefined();
  });

  // Mesuré le 20/12/2026 (Dimensional Singularity), quatre attaques au point près.
  it('Demiurge Saeran : 50 % contre un boss, 30 % au burst 1, 50 % aux bursts 2 et 3', () => {
    // Le bonus par débuff de la cible (`per`) a son test dans solver-attack-context.
    expect(heroes!['2000129'].kitDmg!.filter((d) => !d.per)).toEqual([
      { id: 'trancendent_8_2000129_1', value: 500, target: { boss: true }, minStars: 6 },
      { id: '2000129_U_1_1', value: 300, skills: ['B1'] },
      { id: '2000129_U_2_1', value: 500, skills: ['B2', 'B3'] },
    ]);
  });

  it('passif de Core Fusion : le bonus du second niveau demande la fusion 5', () => {
    for (const id of ['2700003', '2700005']) {
      const core = heroes![id].kitDmg!.filter((d) => d.id.startsWith('core_passive_'));
      expect(core, id).toEqual([
        { id: 'core_passive_element_dmg', value: 500, target: { weak: true } },
        { id: 'core_passive_boss_dmg', value: 500, target: { boss: true }, minFusion: 5 },
      ]);
    }
    expect(heroes!['2700070'].advantage).toEqual([
      { id: 'core_passive_element_super', minFusion: 5 },
    ]);
  });

  // Mesuré le 20/12/2026 (Harshna, Dimensional Singularity) : les trois ensemble.
  it('Skadi S3 : Rush, boss de Singularity et boss se cumulent ; avantage forcé partout', () => {
    const s3 = heroes!['2000114'].kitDmg!.filter((d) => d.skills?.join() === 'S3');
    // Le S3 pose Rush avant de frapper : acquis, sans état à déclarer.
    expect(s3.map(({ value, target, state }) => [value, target ?? state])).toEqual([
      [1000, undefined],
      [500, { boss: true }],
      [1000, { irregular: true }],
      [1000, { singularity: true }],
    ]);
    expect(heroes!['2000114'].advantage).toEqual([{ id: '2000114_0_2' }]);
    // Dahlia porte Hubris's Dominion tout le combat dès le palier de transcendance
    // qui pose son marqueur permanent : sans état à partir de lui, sous état avant.
    expect(heroes!['2000090'].kitDmg!.filter((p) => p.id === '2000090_2_3')).toEqual([
      { id: '2000090_2_3', value: 300, state: { en: "Self has Hubris's Dominion" } },
      { id: '2000090_2_3', value: 300, minStars: 9 },
    ]);
    // Sa PEN de transcendance lit le même Rush : sûre au S3, à déclarer ailleurs.
    const pen = { id: 'trancendent_8_2000114_4', value: 300, minStars: 9 };
    expect(heroes!['2000114'].kitPen!.filter((p) => p.id === pen.id)).toEqual([
      { ...pen, skills: ['S3'] },
      { ...pen, skills: ['S1', 'S2', 'B1', 'B2', 'B3'], state: { en: 'Self has Rush' } },
    ]);
  });

  it('un même état a un seul texte : jamais « Caster has »', () => {
    const texts = Object.values(heroes!).flatMap((h) =>
      [...(h.kitPen ?? []), ...(h.eePen ?? []), ...(h.kitDmg ?? []), ...(h.eeDmg ?? [])].map(
        (p) => p.state?.en ?? '',
      ),
    );
    expect(texts.filter((t) => t.startsWith('Caster'))).toEqual([]);
  });

  it('témoins lus sur les descriptions du jeu', () => {
    const pen = (id: string): KitPen[] => heroes![id].kitPen ?? [];
    // Demiurge Stella : 10 %, et 50 % de plus à l'ultime contre un boss.
    expect(pen('2000053')).toEqual([
      { id: '2000053_1_5', value: 100, skills: ['S1', 'S3', 'B1', 'B2', 'B3'] },
      { id: '2000053_3_5', value: 500, skills: ['S3'], target: { boss: true } },
    ]);
    // Rhona : 30 % contre un boss, partout ; sa baisse de DEF n'en est pas.
    expect(pen('2000008')).toEqual([
      { id: '2000008_passive_3', value: 300, target: { boss: true } },
    ]);
    // Monad Iota S3 : 30 %, 100 % contre un boss (jamais les deux).
    expect(pen('2000111').filter((p) => p.skills?.[0] === 'S3')).toEqual([
      { id: '2000111_3_3', value: 300, skills: ['S3'], target: { boss: false } },
      { id: '2000111_3_4', value: 1000, skills: ['S3'], target: { boss: true } },
    ]);
  });
});

describe('launchPenOf — règles', () => {
  const row = (over: Row): Row => ({
    BuffID: 'x',
    Level: '1',
    Type: 'BT_STAT',
    StatType: 'ST_PIERCE_POWER_RATE',
    ApplyingType: 'OAT_ADD',
    TargetType: 'ME',
    BuffCreateType: 'SKILL_START',
    CreateRate: '1000',
    Value: '300',
    IsTypeOverlap: 'True',
    ...over,
  });
  const hero = { class: 'CCT_MAGE', element: 'CET_WATER' };
  const run = (over: Row, refs?: LaunchSkill[]) =>
    launchPenOf('x', 1, refs, hero, {
      buffs: new Map([['x', [row(over)]]]),
      groups: new Map(),
      effectName: (id) => `#${id}`,
      tooltipGroups: new Map(),
    });

  it('écarte ce qui ne pèse pas sur le coup, et les attaques de soutien', () => {
    expect(run({ BuffCreateType: 'SKILL_FINISH' })).toEqual([]);
    expect(run({ Type: 'BT_STAT_PREMIUM', BuffCreateType: 'PASSIVE' })).toEqual([]);
    expect(run({ CallerSkillType: 'SKT_BACKUP_AERIAL' })).toEqual([]);
    expect(run({ TargetType: 'ENEMY_TEAM' })).toEqual([]);
  });

  it('les attaques qui portent le buff priment sur CallerSkillType', () => {
    expect(run({ CallerSkillType: 'SKT_ALL' }, ['S3', 'B2'])).toEqual([
      { id: 'x', value: 300, skills: ['S3', 'B2'] },
    ]);
  });

  it('condition sur l’élément du héros : tranchée ; condition inconnue : jette', () => {
    expect(run({ BuffConditionType: 'OWNER_ELEMENT', BuffConditionValue: '1' })).toEqual([
      { id: 'x', value: 300 },
    ]);
    expect(run({ BuffConditionType: 'OWNER_ELEMENT', BuffConditionValue: '2' })).toEqual([]);
    expect(() => run({ BuffConditionType: 'OWNER_FOO' })).toThrow(/OWNER_FOO/);
    expect(() => run({ CreateRate: '500' })).toThrow(/tiré au hasard/);
  });
});

describe('kitPenOf — état que l’attaque pose elle-même avant de frapper', () => {
  // Le S3 pose l'effet 82 ; la PEN lit un état. Groupes réels : 45 = { 82 },
  // 40 = { 45, 1045 } (`ToolTipGroupTemplet`).
  const run = (group: string) =>
    kitPenOf(
      {
        class: 'CCT_MAGE',
        element: 'CET_WATER',
        skills: [{ id: 's3' }, { id: 'passive' }],
      } as Parameters<typeof kitPenOf>[0],
      {
        s3: { type: 'SKT_ULTIMATE', levels: [{ level: 1, buffIds: ['pose'] }] },
        passive: { type: 'SKT_CLASS_PASSIVE', levels: [{ level: 1, buffIds: ['pen'] }] },
      } as unknown as Record<string, DamageSkill>,
      { stars: () => 0, fusion: () => 0 },
      {
        buffs: new Map<string, Row[]>([
          [
            'pose',
            [
              {
                BuffID: 'pose',
                Level: '1',
                Type: 'BT_STAT',
                StatType: 'ST_ATK',
                TargetType: 'ME',
                BuffCreateType: 'SKILL_START',
                CallerSkillType: 'SKT_ULTIMATE',
                CreateRate: '1000',
                ToolTipID: '82',
              },
            ],
          ],
          [
            'pen',
            [
              {
                BuffID: 'pen',
                Level: '1',
                Type: 'BT_STAT',
                StatType: 'ST_PIERCE_POWER_RATE',
                ApplyingType: 'OAT_ADD',
                TargetType: 'ME',
                BuffCreateType: 'PASSIVE',
                CreateRate: '1000',
                Value: '300',
                IsTypeOverlap: 'True',
                BuffConditionType: 'OWNER_HAS_BUFF',
                BuffConditionValue: group,
              },
            ],
          ],
        ]),
        groups: new Map(),
        effectName: (id) => `#${id}`,
        tooltipGroups: new Map([
          ['40', ['45', '1045']],
          ['45', ['82']],
        ]),
      },
    );

  it('la condition nomme un groupe : l’effet posé doit en être membre', () => {
    expect(run('45')).toEqual([
      { id: 'pen', value: 300, skills: ['S3'] },
      {
        id: 'pen',
        value: 300,
        skills: ['S1', 'S2', 'B1', 'B2', 'B3'],
        state: { en: 'Self has #45' },
      },
    ]);
    // L'effet 82 n'est pas dans le groupe 40, même si 45 en est : état gardé partout.
    expect(run('40')).toEqual([{ id: 'pen', value: 300, state: { en: 'Self has #40' } }]);
  });
});
