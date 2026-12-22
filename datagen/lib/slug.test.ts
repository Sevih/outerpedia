/**
 * Slugs de personnage : ce sont des URLs publiques. Une collision ajoute un suffixe
 * au perso d'id le plus GRAND, donc un nouveau perso d'id plus petit et de même nom
 * prendrait l'URL d'un ancien : la carte servie ne doit en porter aucune.
 */
import { describe, expect, it } from 'vitest';
import charactersData from '../../data/generated/characters.json';
import mapData from '../../data/generated/characters-slug-to-id.json';
import { buildSlugMap, toSlug } from './slug';
import { emptyDict } from './lang';

const hero = (id: string, en: string, over = {}) => ({ id, name: { ...emptyDict(), en }, ...over });

describe('toSlug', () => {
  it('minuscules, sans accent ni apostrophe, tirets simples', () => {
    expect(toSlug("Holy Night's  Blessing Diané")).toBe('holy-nights-blessing-diane');
    expect(toSlug('K’s – Test!')).toBe('ks-test');
  });
});

describe('buildSlugMap', () => {
  it('surnom en préfixe, core fusion en préfixe figé', () => {
    const nickname = { ...emptyDict(), en: 'Monad' };
    expect(
      buildSlugMap([
        hero('1', 'Iota', { nickname, showNickName: true }),
        hero('2', 'Notia'),
        hero('3', 'Notia', { originalCharacter: '2' }),
      ]),
    ).toEqual({ 'monad-iota': '1', notia: '2', 'core-fusion-notia': '3' });
  });

  it('collision : suffixe par id croissant, quel que soit l’ordre reçu', () => {
    expect(buildSlugMap([hero('9', 'Eva'), hero('5', 'Eva')])).toEqual({ eva: '5', 'eva-2': '9' });
  });
});

describe('characters-slug-to-id.json', () => {
  const map = mapData as Record<string, string>;
  const chars = Object.values(charactersData) as unknown as Parameters<typeof buildSlugMap>[0];

  it('égal à la carte recalculée, un slug par perso, aucun vide', () => {
    expect(map).toEqual(buildSlugMap(chars));
    expect(new Set(Object.values(map)).size).toBe(chars.length);
    expect(Object.keys(map)).not.toContain('');
  });

  it('aucune collision', () => {
    expect(Object.keys(map).filter((s) => /-\d+$/.test(s))).toEqual([]);
  });
});
