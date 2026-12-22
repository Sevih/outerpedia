import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { ItemInline } from './ItemInline';

/** Les noms jp et zh portent des `\n` LITTÉRAUX : jamais affichés tels quels. */
it('un nom sur deux lignes dans les tables s’affiche avec une espace', () => {
  const item = { name: '選択ボックス\\n【レジェンド】', iconSrc: '', grade: 'legend' };
  const html = renderToStaticMarkup(<ItemInline item={item} />);
  expect(html).toContain('選択ボックス 【レジェンド】');
  expect(html).not.toContain('\\n');
});
