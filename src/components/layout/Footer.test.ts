import { expect, it } from 'vitest';
import { PORTED_TOOL_SLUGS } from '@/app/[lang]/tools/registry';
import { FEATURED_TOOLS } from './Footer';

/** Les liens d'outils du pied de page visent `/<slug>` : chacun doit exister. */
it('chaque outil du pied de page a sa page', () => {
  expect(FEATURED_TOOLS.filter((slug) => !PORTED_TOOL_SLUGS.includes(slug))).toEqual([]);
});
