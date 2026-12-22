// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { buttons, click, links, mount, unmount } from '@/lib/testing/dom';
import { computeGearUsage } from '../gear-usage-statistics/usage';
import { computeFinderData } from './finder';
import { GearUsageFinderBrowser, type FinderLabels } from './GearUsageFinderBrowser';

afterEach(unmount);

describe('données curées', () => {
  const data = computeFinderData();

  it('chaque pièce citée par un build est sélectionnable, sa main dans le pool de la pièce', () => {
    for (const field of ['weapons', 'amulets'] as const) {
      const pool = new Map(data[field].map((g) => [g.key, g.mains]));
      expect(pool.size).toBe(data[field].length);
      for (const b of data.builds)
        for (const [key, mains] of Object.entries(b[field])) {
          expect(pool.has(key), `${b.charId} ${key}`).toBe(true);
          for (const m of mains) expect(pool.get(key), `${b.charId} ${key}`).toContain(m);
        }
    }
    const sets = new Set(data.sets.map((s) => s.key));
    for (const b of data.builds) for (const s of b.sets) expect(sets.has(s), s).toBe(true);
  });

  it('mêmes persos par pièce que les statistiques d’usage', () => {
    const usage = computeGearUsage();
    const users = (keys: (b: (typeof data.builds)[number]) => string[]) => {
      const m = new Map<string, Set<string>>();
      for (const b of data.builds)
        for (const k of keys(b)) m.set(k, (m.get(k) ?? new Set()).add(b.charId));
      return Object.fromEntries([...m].map(([k, v]) => [k, [...v].sort()]));
    };
    const stats = (cat: 'weapon' | 'amulet' | 'set') =>
      Object.fromEntries(usage[cat].map((e) => [e.key, [...e.characters].sort()]));
    expect(users((b) => Object.keys(b.weapons))).toEqual(stats('weapon'));
    expect(users((b) => Object.keys(b.amulets))).toEqual(stats('amulet'));
    expect(users((b) => b.sets)).toEqual(stats('set'));
  });
});

describe('écran', () => {
  const gear = (key: string, classLimits: string[] = [], mains = ['HP%', 'ATK%']) => ({
    key,
    name: key,
    icon: 'x',
    grade: 'unique',
    classLimits,
    mains,
  });
  const char = (id: string, cls: string) => ({
    id,
    slug: id.toLowerCase(),
    name: id,
    class: cls,
    element: 'fire',
    rarity: 3,
  });
  const labels: FinderLabels = {
    modes: { reco: { label: 'Reco', desc: '' }, free: { label: 'Free', desc: '' } },
    stepType: 'type',
    stepClass: 'class',
    stepMain: 'main',
    stepSubs: 'subs',
    stepSet: 'set',
    types: { weapon: 'Weapon', amulet: 'Amulet', set: 'Set' },
    matches: 'matches',
    noUsers: 'nobody',
    subs: 'Subs:',
    builds: '{count} builds',
  };
  const build = (charId: string, mains: string[], subs: string[], sets: string[] = []) => ({
    charId,
    weapons: mains.length ? { Sword: mains } : ({} as Record<string, string[]>),
    amulets: {},
    sets,
    subs,
  });
  const show = () =>
    mount(
      <GearUsageFinderBrowser
        weapons={[gear('Sword'), gear('Unused'), gear('Staff', ['mage'])]}
        amulets={[]}
        sets={[gear('Speed')]}
        builds={[
          build('Ana', ['ATK%'], ['ATK', 'CHC']),
          build('Ana', ['ATK%'], ['SPD']),
          build('Bob', ['HP%'], ['ATK', 'SPD'], ['Speed']),
          build('Mia', ['ATK%'], ['ATK']),
        ]}
        characters={[char('Ana', 'striker'), char('Bob', 'striker'), char('Mia', 'mage')]}
        labels={labels}
      />,
    );
  const found = () => links().map((a) => a.textContent);

  it('recommandé : pièces jouées seulement, main stricte, classe respectée', () => {
    show();
    expect(buttons(/Unused/)).toHaveLength(0);
    click(/Sword/);
    expect(found()).toEqual([]);
    click('ATK%');
    expect(found()).toHaveLength(1);
    expect(found()[0]).toContain('Ana');
    expect(found()[0]).toContain('2 builds');
  });

  it('libre : tout le catalogue, meilleur build par perso, main 4 points et substat 1', () => {
    show();
    click('Free');
    expect(buttons(/Unused/)).toHaveLength(1);
    expect(buttons(/Staff/)).toHaveLength(0);
    click(/Sword/);
    click('ATK%');
    click('ATK');
    click('SPD');
    const [first, second] = found();
    expect(first).toContain('5/6');
    expect(first).toContain('Ana');
    expect(second).toContain('2/6');
    expect(second).toContain('Bob');
  });

  it('set : toutes classes, sans main ; changer de pièce vide la suite', () => {
    show();
    click('Set');
    click(/Speed/);
    expect(found()).toHaveLength(1);
    expect(found()[0]).toContain('Bob');
    click('Weapon');
    expect(found()).toEqual([]);
  });
});
