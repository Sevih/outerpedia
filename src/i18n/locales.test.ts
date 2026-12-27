import { expect, it } from 'vitest';
import { LANGS } from '@/lib/i18n/config';
import { getT, loadMessages } from '@/i18n';

it.each(LANGS)('%s : la page Outils n’annonce que des outils du site', async (lang) => {
  const t = await getT(lang);
  const description = t('page.tools.description').toLowerCase();
  expect(description).toContain(t('tools.damage-calculator').toLowerCase());
  // Aucun « gear solver », ni ici ni dans un autre texte de l'interface.
  const forbidden = /solver|ソルバー|솔버|求解器|装备推荐器|solveur|solucionador/i;
  const messages = Object.entries(await loadMessages(lang));
  expect(messages.filter(([, text]) => forbidden.test(text))).toEqual([]);
});
