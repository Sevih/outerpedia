/**
 * Un JSON curé CASSÉ (marqueurs de conflit laissés par un `git pull --rebase`)
 * n'est pas un fichier vide : lu ainsi, l'enregistrement suivant le réécrivait
 * avec la seule entrée saisie, et quick le committait. Chaque store doit lever
 * en nommant le fichier, et laisser ses octets intacts.
 *
 * Écritures réelles dans un tmp via `sandbox()` (cf. `store-fixture`).
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { sandbox } from './store-fixture';

const box = sandbox('unreadable-');
// ⚠ APRÈS `sandbox()` : les stores figent leur chemin au chargement.
const { loadChangelog } = await import('./changelog-store');
const { loadBanners } = await import('./promo-banner-store');
const { loadEventsForAdmin } = await import('./events-store');
const { loadCharacterKitSections, applyCharacterKitCuration } =
  await import('./character-skill-curated-store');
const { loadKitCurationSections, applyKitCuration } = await import('./monster-skill-curated-store');
const { upsertCharacterCurated } = await import('./curated-store');
const { upsertEffectCurated } = await import('./effects-store');
const { loadEeCuratedEntry, upsertEeCurated } = await import('./equipment-curated-store');
const { upsertGearReco } = await import('./gear-reco-store');
const { loadItemCurated, upsertItemCurated } = await import('./item-curated-store');
const { upsertSearchAliases } = await import('./search-alias-store');
const { upsertShortName } = await import('./short-name-store');

const CONFLICT = '{\n<<<<<<< HEAD\n  "a": {}\n=======\n  "b": {}\n>>>>>>> serie\n}\n';

beforeEach(() => box.reset());
afterAll(() => box.dispose());

describe('un curé en conflit git', () => {
  const stores: [file: string, run: () => unknown][] = [
    ['changelog', () => loadChangelog()],
    ['banner', () => loadBanners()],
    ['events', () => loadEventsForAdmin()],
    ['characters', () => upsertCharacterCurated('stella', { rank: 'SS' })],
    ['character-skills', () => loadCharacterKitSections()],
    ['character-skills', () => applyCharacterKitCuration({ cardIds: ['1'], chipHide: {} })],
    ['monster-skills', () => loadKitCurationSections()],
    ['monster-skills', () => applyKitCuration({ kitSkillIds: ['1'], chipHide: {} })],
    ['effects', () => upsertEffectCurated('BT_X', {})],
    ['equipment', () => loadEeCuratedEntry('1')],
    ['equipment', () => upsertEeCurated('1', { rank: 'S' })],
    ['gear-reco', () => upsertGearReco('1', [])],
    ['items', () => loadItemCurated()],
    ['items', () => upsertItemCurated('1', {})],
    ['search-aliases', () => upsertSearchAliases('1', ['x'])],
    ['short-names', () => upsertShortName('1', { en: 'X' })],
  ];
  it.each(stores)('%s.json : lève en le nommant, sans y toucher', async (file, run) => {
    const rel = `data/curated/${file}.json`;
    box.putRaw(rel, CONFLICT);
    await expect((async () => run())()).rejects.toThrow(`${file}.json`);
    expect(box.raw(rel)).toBe(CONFLICT);
  });
});

describe('une liste curée', () => {
  it('absente : vide ; autre chose qu’une liste : une erreur', () => {
    expect(loadChangelog()).toEqual([]);
    box.putRaw('data/curated/changelog.json', '{}');
    expect(() => loadChangelog()).toThrow('une liste JSON est attendue');
  });
});
