/**
 * La barre des tags inline de quick (`ui/tag-bar.mjs`) : la même que celle du
 * champ éditorial du site (`InlineTextField`, page /contribute/pros-cons).
 * Une divergence de boutons ferait insérer à quick des tags que le site
 * n'attend pas, ou lui en ferait manquer : la parité se lit dans la source.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildInlineRefs } from '@/lib/admin/inline-refs';
import { SK_SLOTS, TOKENS, matchRefs, spliceText, tagOf } from './ui/tag-bar.mjs';

const SITE = readFileSync(
  path.join(process.cwd(), 'src/components/contribute/InlineTextField.tsx'),
  'utf8',
);

describe('tag-bar — parité avec InlineTextField du site', () => {
  it('mêmes boutons, même ordre, mêmes listes de refs', () => {
    const site = [
      ...SITE.matchAll(/\{ type: '([^']+)', label: '([^']+)', refsKey: '([^']+)' \}/g),
    ].map(([, type, label, refsKey]) => ({ type, label, refsKey }));
    expect(site.length).toBeGreaterThan(10);
    expect(TOKENS).toEqual(site);
  });

  it('mêmes slots de skill', () => {
    const m = SITE.match(/const SK_SLOTS = (\[[^\]]+\])/);
    expect(m).not.toBeNull();
    expect(SK_SLOTS).toEqual(JSON.parse((m?.[1] ?? '[]').replace(/'/g, '"')));
  });

  it('chaque bouton a sa liste dans les refs servies, non vide', () => {
    const refs = buildInlineRefs();
    for (const t of TOKENS) {
      const list = refs[t.refsKey as keyof typeof refs];
      expect(Array.isArray(list), t.refsKey).toBe(true);
      expect(list.length, t.refsKey).toBeGreaterThan(0);
    }
  });
});

describe('tag-bar — insertion', () => {
  it('le tag a la syntaxe du site ; Skill suffixe son slot', () => {
    expect(tagOf('B', 'Increased Attack', 'S2')).toBe('{B/Increased Attack}');
    expect(tagOf('SK', 'Deckard', 'S3')).toBe('{SK/Deckard|S3}');
  });

  it('remplace la sélection et place le curseur après le tag', () => {
    expect(spliceText('Gives  to allies', 6, 6, '{B/X}')).toEqual({
      text: 'Gives {B/X} to allies',
      caret: 11,
    });
    expect(spliceText('use FOO now', 4, 7, '{P/Rin}')).toEqual({
      text: 'use {P/Rin} now',
      caret: 11,
    });
  });

  it('recherche sur le libellé et la valeur, bornée à 60', () => {
    const list = [
      { value: 'Rin', label: 'Rin' },
      { value: 'Demiurge Stella', label: 'Stella (Demiurge)' },
    ];
    expect(matchRefs(list, 'demi').map((o) => o.value)).toEqual(['Demiurge Stella']);
    expect(matchRefs(list, '  ')).toHaveLength(2);
    // L'aperçu d'une ref (le stage d'un {U/…}) se cherche aussi.
    const unlock = [
      { value: 'PVP', label: 'Arena', hint: 'S1-1-6 "Commotion at the Tavern"' },
      { value: 'AGIT_MAIN', label: 'Base', hint: 'S1-3-0 "Not in Great Shape"' },
    ];
    expect(matchRefs(unlock, 'tavern').map((o) => o.value)).toEqual(['PVP']);
    expect(matchRefs(unlock, 's1-3').map((o) => o.value)).toEqual(['AGIT_MAIN']);
    // R-131 : trouvées par le nom ou la valeur d'abord, puis par l'aperçu seul.
    const story = [
      { value: 'AGIT_MAIN', label: 'Base', hint: 'S1-3-0 "Not in Great Shape" (Story)' },
      { value: 'STORY_HARD', label: 'Story Hard', hint: 'S1-5-5 "A Cold Night"' },
      {
        value: 'PVE_FARMING_DUNGEON',
        label: 'Ark Raid',
        hint: 'S1-2-7 "For Luna\'s Sake" (Story)',
      },
      { value: 'STORY_MODE', label: 'Adventure', hint: 'Intro' },
    ];
    expect(matchRefs(story, 'story').map((o) => o.value)).toEqual([
      'STORY_HARD',
      'STORY_MODE',
      'AGIT_MAIN',
      'PVE_FARMING_DUNGEON',
    ]);
    const many = Array.from({ length: 80 }, (_, i) => ({ value: `v${i}`, label: `l${i}` }));
    expect(matchRefs(many, '')).toHaveLength(60);
  });
});
