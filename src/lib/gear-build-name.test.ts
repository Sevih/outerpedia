import { describe, expect, it } from 'vitest';
import { buildName, type BuildNameWords } from './gear-build-name';

const words: BuildNameWords = {
  set: (id) => ({ s: 'Speed', p: 'Penetration', i: 'Immunity', w: 'Swiftness' })[id] ?? id,
  tag: (tag) => tag.toUpperCase(),
  mix: (set) => `${set} mix`,
};
const c = (...ids: string[]) => ids.map((set) => ({ set }));

describe('buildName', () => {
  it.each([
    ['un set de 4 pièces', [c('p')], [], 'Penetration'],
    ['deux sets de 2 pièces', [c('i', 'w')], [], 'Immunity + Swiftness'],
    ['des combos qui partagent un set', [c('p', 's'), c('i', 'p')], [], 'Penetration mix'],
    ['une mention', [c('s')], ['pvp'], 'Speed (PVP)'],
    ['plusieurs mentions', [c('s')], ['support', 'pvp'], 'Speed (SUPPORT / PVP)'],
    ['des combos sans set commun', [c('p'), c('s', 'i')], ['dps'], 'DPS'],
    ['rien pour le nommer', [c('p'), c('s', 'i')], [], ''],
    ['aucun set', [], [], ''],
  ])('%s', (_, combos, tags, expected) => {
    expect(buildName(combos, tags, words)).toBe(expected);
  });
});
