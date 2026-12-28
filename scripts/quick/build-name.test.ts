/** Le nom de build de la page (`ui/build-name.mjs`) et celui du site ne divergent pas. */
import { expect, it } from 'vitest';
import { loadGearPresets, loadGearReco } from '@/lib/data/gear-reco';
import { RECO_WORDS } from '@/lib/data/reco-api';
import { buildName } from '@/lib/gear-build-name';
import { buildName as pageName } from './ui/build-name.mjs';

it('même nom sur tous les builds du fichier, et sur les cas qu’il n’a pas', () => {
  const presets = loadGearPresets();
  const cases = Object.values(loadGearReco())
    .flat()
    .map((b) => ({
      combos: (b.sets ?? []).map((c) => c.pieces ?? presets.sets[c.preset!]),
      tags: b.tags ?? [],
    }));
  const combo = (...ids: string[]) => ids.map((set) => ({ set, count: 2 }));
  cases.push(
    { combos: [], tags: [] },
    { combos: [combo('1', '2'), combo('3', '5')], tags: [] },
    { combos: [combo('1', '2'), combo('2', '3')], tags: ['dps', 'pvp'] },
  );
  for (const { combos, tags } of cases)
    expect(pageName(combos, tags, RECO_WORDS)).toBe(buildName(combos, tags, RECO_WORDS));
});
