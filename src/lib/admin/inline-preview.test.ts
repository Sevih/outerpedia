/**
 * L'aperçu inline de quick (`resolveInlinePreview`) : un `{U/…}` rend le stage
 * et son titre ; un `{U/…}` ou un `{V/…}` sans correspondance est signalé comme
 * les autres tags morts, avec sa raison.
 */
import { describe, expect, it } from 'vitest';
import { resolveInlinePreview } from './inline-preview';
import { unlockConditionText } from '@/lib/data/unlock-content';
import { gameValueText } from '@/lib/data/game-values';

describe('resolveInlinePreview — {U/…} et {V/…}', () => {
  it('un {U/…} connu : le texte du jeu, contrôle vert', async () => {
    const out = await resolveInlinePreview('Unlock: {U/PVP}.', 'en');
    expect(JSON.stringify(out.segments)).toContain(
      JSON.stringify(unlockConditionText('PVP', 'en')).slice(1, -1),
    );
    expect(out.checks).toEqual([expect.objectContaining({ type: 'U', value: 'PVP', ok: true })]);
  });

  it('un {U/…} inconnu est un tag mort, avec sa raison', async () => {
    const { checks } = await resolveInlinePreview('{U/NOT_A_CONTENT}', 'en');
    expect(checks).toEqual([
      expect.objectContaining({
        type: 'U',
        value: 'NOT_A_CONTENT',
        ok: false,
        reason: 'contenu de déblocage inconnu',
      }),
    ]);
  });

  it('un {V/…} connu passe, un inconnu est un tag mort', async () => {
    expect(gameValueText('character-max-level', 'en')).toBeTruthy();
    const { checks } = await resolveInlinePreview('{V/character-max-level} et {V/not-a-key}', 'en');
    expect(checks.map((c) => [c.type, c.value, c.ok, c.reason])).toEqual([
      ['V', 'character-max-level', true, undefined],
      ['V', 'not-a-key', false, 'valeur du jeu inconnue'],
    ]);
  });
});
