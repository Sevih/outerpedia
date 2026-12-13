/** Tags `{V/clé}` des réponses de la FAQ : clés du registre, mêmes tags dans les six langues. */
import { describe, expect, it } from 'vitest';
import { gameValueTagIssues } from '../game-value-tags';
import { LABELS } from './content';

describe('beginner-faq — tags V', () => {
  it('clés connues, mêmes tags dans les six langues', () => {
    expect(gameValueTagIssues(LABELS)).toEqual([]);
  });
});
