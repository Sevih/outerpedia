import { getT, type TranslationKey } from '@/i18n';
import type { Lang } from '@/lib/i18n/config';
import { getPatchPostsFor, patchPostsLang } from '@/lib/data/patch-posts';
import { PatchHistoryBrowser } from '../lazy';
import type { PatchHistoryLabels } from './PatchHistoryBrowser';

const TYPES = [
  'update',
  'notice',
  'event',
  'devnote',
  'known-issue',
  'patchnotes',
  'developer-notes',
  'compendium',
  'media-archives',
  'official-4-cut-cartoon',
  'probabilities',
  'world-introduction',
];

/**
 * Patch & Dev Notes — wrapper SERVEUR : sert les posts major9 de la langue
 * courante (`posts.json`, scrape getNews — en/jp/kr seulement : zh ET fr
 * retombent sur en, bandeau `zh_fallback` reformulé par locale) + les
 * libellés. Sans leur texte : titre, date, type et slug seulement (le texte
 * pesait 4,6 Mo de HTML) ; le client le demande à `/api/patch-notes` à
 * l'ouverture d'un post ou à la première recherche. L'archive Smilegate (EN,
 * figée) n'est PAS embarquée ici non plus : chunk séparé à la demande.
 */
export default async function PatchHistory({ lang }: { lang: Lang }) {
  const t = await getT(lang);
  const effectiveLang = patchPostsLang(lang);
  const posts = getPatchPostsFor(effectiveLang).map(({ id, date, slug, type, title }) => ({
    id,
    date,
    slug,
    type,
    title,
  }));

  const labels: PatchHistoryLabels = {
    eras: {
      major9: t('tools.patch-history.era.major9'),
      smilegate: t('tools.patch-history.era.smilegate'),
    },
    types: Object.fromEntries(
      TYPES.map((type) => [type, t(`tools.patch-history.type.${type}` as TranslationKey)]),
    ),
    all: t('common.all'),
    search: t('common.search'),
    loading: t('common.loading'),
    retry: t('common.retry'),
    loadError: t('common.load_error'),
    noResults: t('search.no_results'),
    zhFallback: t('tools.patch-history.zh_fallback'),
    legacyEnOnly: t('tools.patch-history.legacy_en_only'),
  };

  return (
    <PatchHistoryBrowser
      posts={posts}
      postsLang={effectiveLang}
      labels={labels}
      fallbackToEn={lang !== effectiveLang}
      isEn={lang === 'en'}
    />
  );
}
