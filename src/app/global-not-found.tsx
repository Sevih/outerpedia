import type { Metadata } from 'next';
import { NotFoundScript } from '@/components/layout/NotFoundScript';
import { NotFoundView } from '@/components/layout/NotFoundView';
import { DEFAULT_LANG, LANGS } from '@/lib/i18n/config';
import { RootDocument } from './root-document';

export const metadata: Metadata = { title: '404 | Outerpedia', robots: { index: false } };

/**
 * 404 des adresses qu'aucune route ne sert (`dynamicParams = false`, chemin
 * inconnu) : Next la rend sans passer par le layout `[lang]`, donc sans langue.
 * Page STATIQUE (les robots en demandent beaucoup) : les six langues y sont,
 * un script pose avant l'affichage celle de l'hôte. Sans script : l'anglais.
 */
export default function GlobalNotFound() {
  return (
    <RootDocument lang={DEFAULT_LANG}>
      <main>
        {LANGS.map((lang) => (
          <div key={lang} data-404={lang} hidden={lang !== DEFAULT_LANG} suppressHydrationWarning>
            <NotFoundView lang={lang} />
          </div>
        ))}
      </main>
      <NotFoundScript />
    </RootDocument>
  );
}
