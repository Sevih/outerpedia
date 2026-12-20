/**
 * Bonus +15 de la Singularity : construction depuis les tables (sautée sans
 * GAMEDATA_ROOT), et lignes de buff présentes dans le moteur damage pour toutes
 * les options décrites par le wiki (+15, Chaos Reactor, Chaos Module).
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { gamedata } from '../lib/paths';
import type { ChaosModuleFile, ChaosReactorFile } from './chaos-equipment';
import {
  buildSingularityOptions,
  singularityOptionGradeOf,
  type SingularityOptionsFile,
} from './singularity-options';

const path = (f: string): string => resolve('data/generated', f);
const read = <T>(f: string): T => JSON.parse(readFileSync(path(f), 'utf8')) as T;

describe('singularityOptionGradeOf', () => {
  it('lit la lettre qui ouvre le texte, jette sans elle', () => {
    expect(singularityOptionGradeOf({ ID: '1' }, '<color=#ff00ff>S+</color> DMG')).toBe('S+');
    expect(singularityOptionGradeOf({ ID: '1' }, '<color=#27D054>C</color> DMG')).toBe('C');
    expect(() => singularityOptionGradeOf({ ID: '1' }, 'DMG dealt')).toThrow(/sans rang/);
  });
});

describe.skipIf(!existsSync(gamedata('files/bundles/manifest.dat')))(
  'singularity-options (tables)',
  () => {
    it('deux groupes, chaque effet du rang C au rang S+, textes complets', () => {
      const { groups } = buildSingularityOptions();
      expect(Object.keys(groups)).toEqual(['30000', '31000']);
      for (const options of Object.values(groups)) {
        const grades = new Map<string, Set<string>>();
        for (const o of options) {
          grades.set(o.effect, (grades.get(o.effect) ?? new Set()).add(o.grade));
          for (const text of [...Object.values(o.name), ...Object.values(o.desc)])
            expect(text, o.id).not.toBe('');
        }
        for (const [effect, seen] of grades) expect([...seen], effect).toContain('S+');
        for (const [effect, seen] of grades) expect([...seen], effect).toContain('C');
      }
    });
  },
);

describe('options du wiki : chaque buff a sa ligne dans le moteur', () => {
  const { buffs } = read<{ buffs: Record<string, unknown> }>('damage/buffs.json');
  it('Chaos Reactor et Chaos Module', () => {
    const reactor = read<ChaosReactorFile>('equipment/chaos-reactor.json');
    const modules = read<ChaosModuleFile>('equipment/chaos-module.json');
    const refs = [
      ...Object.values(reactor.pools).flatMap((p) => p.flatMap((o) => o.buffId ?? [])),
      ...Object.values(modules.groups).flatMap((g) => g.map((o) => o.buffId)),
    ];
    expect(refs.length).toBeGreaterThan(300);
    expect(refs.filter((b) => !buffs[b])).toEqual([]);
  });
  // Dès la promotion du fichier (geste de sevih).
  it.skipIf(!existsSync(path('equipment/singularity-options.json')))('bonus +15', () => {
    const { groups } = read<SingularityOptionsFile>('equipment/singularity-options.json');
    const refs = Object.values(groups).flatMap((g) => g.map((o) => o.buffId));
    expect(refs.filter((b) => !buffs[b])).toEqual([]);
  });
});
