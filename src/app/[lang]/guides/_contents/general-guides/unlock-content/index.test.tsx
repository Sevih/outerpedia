/**
 * Rendu du guide « Unlocking Content » (R-138). Le guide lève une erreur au
 * build quand une entrée `auto` de notes.ts vise un ContentType absent de
 * `unlock-content.json` : sans test de rendu, seul le build le voyait (cas des
 * contenus retirés du jeu, 16/12).
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RETIRED_CONTENT } from '@datagen/generators/unlock-content';
import { getUnlockEntry } from '@/lib/data/unlock-content';
import { LANGS } from '@/lib/i18n/config';
import UnlockContentGuide from './index';
import { ENTRIES } from './notes';

const AUTO = ENTRIES.flatMap((e) => (e.source === 'auto' ? [e.contentType] : []));

describe('unlock-content — rendu', () => {
  it.each(LANGS)('%s : rendu sans erreur, aucun tag en clair', async (lang) => {
    const html = renderToStaticMarkup(await UnlockContentGuide({ lang }));
    expect(html).toContain('<table');
    expect(html).not.toMatch(/\{[A-Z]+(-[A-Z]+)?\//);
  });

  it('chaque entrée auto vise un ContentType des données', () => {
    expect(AUTO.filter((ct) => !getUnlockEntry(ct))).toEqual([]);
  });

  // Le générateur écarte ces ContentType : une entrée qui les vise casserait le
  // build au prochain promote, même si le JSON servi les porte encore.
  it('aucune entrée auto ne vise un contenu retiré du jeu', () => {
    expect(AUTO.filter((ct) => RETIRED_CONTENT.has(ct))).toEqual([]);
  });
});
