import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { allEquipmentSlugs } from '@/lib/data/equipment-detail';
import EquipmentPage from './page';

// La liste seule : les onglets ont leurs propres tests.
vi.mock('@/components/equipment/EquipmentBrowser', () => ({ EquipmentBrowser: () => null }));

const html = async (lang: string) =>
  renderToStaticMarkup(await EquipmentPage({ params: Promise.resolve({ lang }) }));

it('/equipment lie chaque fiche du plan du site, une fois, dans la langue de la page', async () => {
  const slugs = (s: string) => [...s.matchAll(/href="\/equipment\/([^"]+)"/g)].map((m) => m[1]);
  const [en, jp] = [await html('en'), await html('jp')];
  expect(slugs(en).sort()).toEqual([...new Set(allEquipmentSlugs())].sort());
  expect(slugs(jp).sort()).toEqual(slugs(en).sort());
  const names = (s: string) => new Set([...s.matchAll(/<a [^>]*>([^<]+)</g)].map((m) => m[1]));
  // « Power & Ambition » n'est pas traduit dans le jeu.
  const shared = [...names(jp)].filter((n) => names(en).has(n));
  expect(shared).toEqual(['Power &amp; Ambition']);
});
