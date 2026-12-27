/**
 * Les guides sans test à eux se RENDENT dans les six langues, tous onglets
 * compris : parse-text y tourne en strict, donc une balise morte ou un nom
 * absent des données jette ici au lieu de casser le build de production.
 */
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { LANGS, type Lang } from '@/lib/i18n/config';
import type { GuideContentProps } from '@/lib/data/guides';
import { renderAllTabsAsync } from './general-guides/render-all-tabs';

type Page = (props: GuideContentProps) => ReactNode | Promise<ReactNode>;

const PAGES: Record<string, () => Promise<{ default: unknown }>> = {
  'general-guides/core-fusion': () => import('./general-guides/core-fusion'),
  'general-guides/free-heroes-start-banner': () =>
    import('./general-guides/free-heroes-start-banner'),
  'general-guides/quirk': () => import('./general-guides/quirk'),
  'general-guides/shop-purchase-priorities': () =>
    import('./general-guides/shop-purchase-priorities'),
  'general-guides/stats': () => import('./general-guides/stats'),
  'general-guides/timegate-resource': () => import('./general-guides/timegate-resource'),
  'other/how-to-play': () => import('./other/how-to-play'),
  'other/outerplane-on-linux': () => import('./other/outerplane-on-linux'),
  'other/roadmap-2026': () => import('./other/roadmap-2026'),
  'other/roadmap-2026-h2': () => import('./other/roadmap-2026-h2'),
  'other/service-transfer': () => import('./other/service-transfer'),
};

describe.each(Object.keys(PAGES))('%s — rendu', (key) => {
  it.each(LANGS)('%s : la page et ses onglets, aucune balise en clair', async (lang: Lang) => {
    const Guide = (await PAGES[key]()).default as Page;
    const html = await renderAllTabsAsync(await Guide({ lang } as GuideContentProps));
    expect(html.length).toBeGreaterThan(500);
    expect(html).not.toMatch(/\{[A-Z]+(-[A-Z]+)?\//);
    expect(html).not.toMatch(/\bundefined\b|\[object Object\]/);
  });
});
