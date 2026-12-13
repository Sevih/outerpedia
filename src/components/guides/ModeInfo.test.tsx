/**
 * La condition de déblocage d'une catégorie peut citer `{U/…}` : ModeInfo la
 * résout dans la langue de la page (encart Chaos Rift), sans tag en clair.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LANGS } from '@/lib/i18n/config';
import { GUIDE_CATEGORIES } from '@/lib/data/guide-categories';
import { unlockConditionText } from '@/lib/data/unlock-content';
import { ModeInfo } from './ModeInfo';

describe('ModeInfo — condition de déblocage', () => {
  const info = GUIDE_CATEGORIES['chaos-rift']?.info;

  it('l’encart Chaos Rift cite {U/CHAOS_RIFT}', () => {
    expect(info?.unlock?.en).toContain('{U/CHAOS_RIFT}');
  });

  it.each(LANGS)('%s : condition lue dans les tables, aucun tag en clair', (lang) => {
    const html = renderToStaticMarkup(<ModeInfo info={info!} lang={lang} />);
    expect(html).not.toMatch(/\{U\//);
    const cond = unlockConditionText('CHAOS_RIFT', lang)!;
    expect(html).toContain(cond.replace(/"/g, '&quot;'));
  });
});
