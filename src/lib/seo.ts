/**
 * SEO centralisé — métadonnées de page + builders JSON-LD.
 *
 * Objectif : chaque page n'a qu'à appeler `createPageMetadata` (canonical +
 * hreflang + OpenGraph + Twitter) et éventuellement un builder JSON-LD, sans
 * redupliquer la logique d'URL/langue. Porté puis adapté à la config actuelle.
 */
import type { Metadata } from 'next';
import type { TFunction } from '@/i18n';
import { LANGUAGES, LANGS, DEFAULT_LANG, normalizeLang, type Lang } from '@/lib/i18n/config';
import { img } from '@/lib/images';
import { getBaseUrl, buildUrl, CANONICAL_ORIGIN } from '@/lib/site';
import { serverNow } from '@/lib/time';

// URL / domaine : le profil de déploiement (origine, routage, index) vit dans
// src/lib/site.ts — source UNIQUE. Réexporté ici pour préserver les imports
// historiques `@/lib/seo` (robots, sitemap, llms.txt, layout).
export { getBaseUrl, buildUrl };

/** « Month Year » localisé pour les titres SEO dynamiques (tier lists…). */
export function getMonthYear(lang: Lang): string {
  return serverNow().toLocaleString(LANGUAGES[normalizeLang(lang)].htmlLang, {
    month: 'long',
    year: 'numeric',
  });
}

const SITE_NAME = 'Outerpedia';

/**
 * Plages Unicode des caractères LARGES ou pleine chasse : chacun occupe, dans un
 * résultat de recherche, la place de deux lettres latines. Bornes incluses,
 * noms des blocs Unicode. Tout le reste compte 1 — y compris les emoji et la
 * ponctuation de largeur « ambiguë » (« — », « … », « · », guillemets courbes),
 * pour qu'un texte latin mesure exactement son nombre de caractères.
 */
const WIDE_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x1100, 0x115f], // Hangul Jamo, consonnes initiales
  [0x2e80, 0x2fdf], // CJK Radicals Supplement, Kangxi Radicals
  [0x2ff0, 0x303e], // Ideographic Description, CJK Symbols and Punctuation (、。「」〜)
  [0x3040, 0x30ff], // Hiragana, Katakana (dont « ・ » et « ー »)
  [0x3100, 0x312f], // Bopomofo
  [0x3130, 0x318f], // Hangul Compatibility Jamo
  [0x3190, 0x31ff], // Kanbun, Bopomofo Extended, CJK Strokes, Katakana Phonetic Extensions
  [0x3200, 0x33ff], // Enclosed CJK Letters and Months, CJK Compatibility
  [0x3400, 0x4dbf], // CJK Unified Ideographs Extension A
  [0x4e00, 0x9fff], // CJK Unified Ideographs
  [0xa960, 0xa97f], // Hangul Jamo Extended-A
  [0xac00, 0xd7a3], // Hangul Syllables
  [0xf900, 0xfaff], // CJK Compatibility Ideographs
  [0xfe10, 0xfe19], // Vertical Forms
  [0xfe30, 0xfe6f], // CJK Compatibility Forms, Small Form Variants
  // Halfwidth and Fullwidth Forms : la moitié pleine chasse seulement (！，：（）
  // ＡＢＣ ～ puis ￥ ￦). Les katakana et hangul demi-chasse (U+FF61–FFDC)
  // restent à 1.
  [0xff01, 0xff60],
  [0xffe0, 0xffe6],
  [0x1b000, 0x1b16f], // Kana Supplement, Kana Extended-A, Small Kana Extension
  [0x20000, 0x3fffd], // CJK Unified Ideographs Extensions B et suivantes (plans 2 et 3)
];

/**
 * Largeur d'affichage d'un texte, en lettres latines : un caractère large ou
 * pleine chasse (cf. `WIDE_RANGES`) compte 2, tout autre point de code 1. C'est
 * l'unité des bornes SEO, ici et dans `scripts/seo-lengths.ts` : une description
 * japonaise de 60 caractères est aussi large qu'une anglaise de 120.
 */
export function displayWidth(text: string): number {
  let width = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    // Sous U+1100, rien n'est large : le latin ne parcourt pas les plages.
    const wide = code >= 0x1100 && WIDE_RANGES.some(([min, max]) => code >= min && code <= max);
    width += wide ? 2 : 1;
  }
  return width;
}

/**
 * Largeur maximale d'un titre (cf. `displayWidth`) : au-delà, un moteur le
 * coupe. C'est la borne que mesure `scripts/seo-lengths.ts`, qui l'importe d'ici.
 */
export const TITLE_MAX_LENGTH = 60;

/**
 * Vrai quand « {titre} | Outerpedia » déborde de `TITLE_MAX_LENGTH`. Compté en
 * largeur, comme la mesure : un titre japonais de 24 caractères déborde déjà.
 */
function siteSuffixOverflows(title: string): boolean {
  return displayWidth(`${title} | ${SITE_NAME}`) > TITLE_MAX_LENGTH;
}

/**
 * Largeur maximale d'une description : même rôle que `TITLE_MAX_LENGTH`, même
 * unité, même importateur (`scripts/seo-lengths.ts`).
 */
export const DESCRIPTION_MAX_LENGTH = 160;

/** Vrai quand `text` porte déjà `name`, à la casse près. */
export function mentionsName(text: string, name: string): boolean {
  const needle = name.trim().toLowerCase();
  return needle !== '' && text.toLowerCase().includes(needle);
}

/**
 * « {titre} — {portée} » : la portée (le libellé de catégorie d'un guide) sépare
 * deux pages de même titre. Quand le titre la nomme déjà (« Frost Legion Guild
 * Raid Guide » dans Guild Raid), elle ne se répète pas : il ne reste que
 * `detail` (la profondeur d'un Monad Gate), ou rien.
 *
 * Un titre qui n'est QUE la portée la garde : seul, il ne resterait qu'un
 * libellé nu (« Skyward Tower », 26 caractères avec le nom du site, sous la
 * borne basse de la mesure). C'est alors le titre du guide qu'il faut enrichir,
 * pas le gabarit.
 */
export function scopedTitle(title: string, scope: string, detail?: string): string {
  const same = title.trim().toLowerCase() === scope.trim().toLowerCase();
  const parts = [!same && mentionsName(title, scope) ? '' : scope, detail ?? ''].filter(Boolean);
  return parts.length > 0 ? `${title} — ${parts.join(' ')}` : title;
}

/**
 * Titre d'une page de catégorie de guides. Le libellé seul (« Adventure ») est
 * trop court pour un résultat de recherche : le gabarit lui ajoute « Guides »
 * et le nom du jeu. Un libellé qui dit déjà « guides » (« Other Guides »,
 * « Guides généraux ») prend le gabarit sans le mot — c'est la clé
 * `meta_title_word` qui dit, par langue, quel mot chercher.
 */
export function guideCategoryTitle(label: string, t: TFunction): string {
  const template = mentionsName(label, t('page.guides.category.meta_title_word'))
    ? 'page.guides.category.meta_title_bare'
    : 'page.guides.category.meta_title';
  return t(template, { category: label });
}

/**
 * « {préfixe} — {description} », sauf quand le préfixe fait déborder de
 * `DESCRIPTION_MAX_LENGTH` : il saute alors, comme le nom du site dans un titre
 * trop long. Compté en largeur, comme la mesure. Une description déjà trop
 * longue seule sort telle quelle — la raccourcir est un travail d'écriture, pas
 * de gabarit.
 */
export function prefixedDescription(prefix: string, description: string): string {
  const full = `${prefix} — ${description}`;
  return displayWidth(full) > DESCRIPTION_MAX_LENGTH ? description : full;
}

/** Ponctuation qu'on ne laisse pas pendre devant les points de suspension. */
const TRAILING_PUNCTUATION = /[\s,;:.!?—–\-、。，；：！？]+$/u;
/**
 * Recul maximal, en largeur, pour trouver une limite de mot. Au-delà, le texte
 * n'en a pas à cet endroit (japonais, chinois : une espace toutes les quelques
 * phrases) et y reculer jetterait la moitié de la description.
 */
const WORD_BOUNDARY_WINDOW = 30;

/**
 * Coupe une description trop large à la dernière limite de mot qui tient dans
 * `max` (une largeur, cf. `displayWidth`), points de suspension compris. Sous la
 * borne, le texte sort intact. Sans limite de mot à portée (cf.
 * `WORD_BOUNDARY_WINDOW`), la coupe tombe au caractère.
 */
export function truncateDescription(text: string, max = DESCRIPTION_MAX_LENGTH): string {
  const chars = [...text.trim()];
  if (displayWidth(text.trim()) <= max) return chars.join('');
  // `max - 1` : la place de « … ». `cut` = premier caractère qui n'y tient plus.
  let cut = 0;
  for (let width = 0; cut < chars.length; cut++) {
    width += displayWidth(chars[cut]);
    if (width > max - 1) break;
  }
  const head = chars.slice(0, cut);
  // Le caractère suivant est une espace : la coupe tombe déjà entre deux mots.
  let end = head.length;
  if (!/\s/u.test(chars[cut])) {
    const lastSpace = head.findLastIndex((c) => /\s/u.test(c));
    if (lastSpace !== -1 && displayWidth(head.slice(lastSpace).join('')) <= WORD_BOUNDARY_WINDOW) {
      end = lastSpace;
    }
  }
  return `${head.slice(0, end).join('').replace(TRAILING_PUNCTUATION, '')}…`;
}

/**
 * Carte de partage par défaut — passe par la base R2, comme toute image du site.
 * Elle était écrite en chemin racine (`/images/…`), donc résolue contre le
 * domaine du site : ça marchait en dev (une route y sert `.assets-staging/`) et
 * pointait dans le vide en prod, où `/images/*` n'est servi par personne. Toutes
 * les pages sans `ogImage` explicite avaient donc une carte cassée.
 */
const DEFAULT_OG_IMAGE = img.ogDefault();

/** Alternates hreflang pour un path (toutes les langues + x-default). */
function buildAlternates(path: string): Record<string, string> {
  const languages: Record<string, string> = {};
  for (const l of LANGS) languages[LANGUAGES[l].htmlLang] = buildUrl(l, path);
  languages['x-default'] = buildUrl(DEFAULT_LANG, path);
  return languages;
}

const OG_LOCALE = Object.fromEntries(
  LANGS.map((l) => [l, LANGUAGES[l].htmlLang.replace('-', '_')]),
) as Record<Lang, string>;

type PageMetadataOptions = {
  lang: Lang;
  path: string;
  /**
   * Page qui n'est PAS une entité de recherche autonome : canonical ET hreflang
   * pointent vers `canonicalPath` au lieu de la page elle-même. Les deux vont
   * ENSEMBLE — un hreflang qui annoncerait la page canonicalisée contredirait le
   * canonical, et Google ignore les paires en conflit. `og:url` reste sur `path`
   * (l'URL réellement partagée). Absent = la page se canonicalise sur elle-même,
   * cas par défaut.
   */
  canonicalPath?: string;
  title: string;
  description: string;
  ogImage?: string;
  ogImageSize?: { width: number; height: number };
  noindex?: boolean;
  /**
   * Page de type ARTICLE (guides) : bascule `og:type=article` et pose
   * `article:published_time`/`modified_time`/`author` (dates ISO). Absent =
   * page `website` classique.
   */
  article?: { publishedTime?: string; modifiedTime?: string; authors?: string[] };
};

/**
 * Métadonnées complètes d'une page (title/desc/OG/Twitter/hreflang/robots).
 * NB : pas de `keywords` — la balise meta keywords est ignorée par les moteurs.
 *
 * TITRE TROP LONG : quand « {titre} | Outerpedia » déborde de
 * `TITLE_MAX_LENGTH` (en largeur, cf. `displayWidth`), c'est le nom du site
 * qu'on lâche, jamais un morceau du titre (décision du 2026-10-04). Le `<title>` sort alors en `absolute`, qui
 * court-circuite le gabarit « %s | Outerpedia » du layout, et `og:title` /
 * `twitter:title` suivent. Sous la borne, rien ne bouge.
 */
export function createPageMetadata({
  lang,
  path,
  canonicalPath,
  title,
  description,
  ogImage = DEFAULT_OG_IMAGE,
  ogImageSize,
  noindex = false,
  article,
}: PageMetadataOptions): Metadata {
  const url = buildUrl(lang, path);
  const canonicalUrl = canonicalPath ? buildUrl(lang, canonicalPath) : url;
  const bare = siteSuffixOverflows(title);
  const fullTitle = bare || title === SITE_NAME ? title : `${title} | ${SITE_NAME}`;
  const isDefault = ogImage === DEFAULT_OG_IMAGE;
  const { width, height } =
    ogImageSize ?? (isDefault ? { width: 1200, height: 630 } : { width: 150, height: 150 });

  const ogBase = {
    title: fullTitle,
    description,
    url,
    siteName: SITE_NAME,
    locale: OG_LOCALE[normalizeLang(lang)],
    images: [{ url: ogImage, width, height }],
  };
  const openGraph: Metadata['openGraph'] = article
    ? {
        ...ogBase,
        type: 'article',
        ...(article.publishedTime ? { publishedTime: article.publishedTime } : {}),
        ...(article.modifiedTime ? { modifiedTime: article.modifiedTime } : {}),
        ...(article.authors ? { authors: article.authors } : {}),
      }
    : { ...ogBase, type: 'website' };

  return {
    title: bare ? { absolute: title } : title,
    description,
    alternates: { canonical: canonicalUrl, languages: buildAlternates(canonicalPath ?? path) },
    openGraph,
    twitter: {
      card: isDefault || width > height ? 'summary_large_image' : 'summary',
      title: fullTitle,
      description,
      images: [ogImage],
    },
    ...(noindex && { robots: { index: false, follow: false } }),
  };
}

// ─── Builders JSON-LD ────────────────────────────────────────────────────────
// @id stables (origine canonique, cf. src/lib/site.ts) pour que les cross-refs
// survivent aux sous-domaines de langue d'un même déploiement.
const WEBSITE_ID = `${CANONICAL_ORIGIN}/#website`;
const VIDEOGAME_ID = `${CANONICAL_ORIGIN}/#videogame`;
const ORGANIZATION_ID = `${CANONICAL_ORIGIN}/#organization`;
const PUBLISHER_ID = `${CANONICAL_ORIGIN}/#publisher`;
/**
 * Logo de l'éditeur (JSON-LD `Organization`) — l'icône PWA, servie depuis
 * `public/icons/` par Next lui-même.
 *
 * Pointait `/images/logo.png` : le MÊME piège que l'image OG par défaut (cf.
 * `DEFAULT_OG_IMAGE` plus haut) — un chemin racine résolu contre le domaine du
 * SITE, où `/images/*` n'est servi par personne en prod. Corrigé pour l'OG, ce
 * logo-ci avait survécu, et partait donc en 404 dans le JSON-LD de CHAQUE page
 * (repéré le 2026-07-22 dans le rapport de couverture Search Console). On ne
 * repasse pas par `img.*` (bucket R2) exprès : `/icons/` est servi par l'app
 * sur tous les hôtes de langue, sans dépendre de la base d'assets.
 */
const LOGO_PATH = '/icons/icon-512x512.png';

type JsonLdValue = string | number | boolean | null | JsonLdNode | JsonLdValue[];
type JsonLdNode = { [key: string]: JsonLdValue };

const absImage = (image?: string): string | undefined =>
  image ? (image.startsWith('http') ? image : `${CANONICAL_ORIGIN}${image}`) : undefined;

/** WebSite + VideoGame + éditeurs en @graph connecté (émis une fois par page). */
export function buildSiteJsonLd(lang: Lang, description: string): JsonLdNode {
  const safeLang = normalizeLang(lang);
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': WEBSITE_ID,
        url: buildUrl(safeLang, '/'),
        name: SITE_NAME,
        description,
        inLanguage: LANGUAGES[safeLang].htmlLang,
        about: { '@id': VIDEOGAME_ID },
      },
      {
        '@type': 'VideoGame',
        '@id': VIDEOGAME_ID,
        name: 'Outerplane',
        applicationCategory: 'Game',
        genre: 'RPG',
        gamePlatform: ['Android', 'iOS'],
        operatingSystem: ['Android', 'iOS'],
        publisher: { '@id': ORGANIZATION_ID },
      },
      // Major9 a racheté l'IP Outerplane et l'équipe de dev à VA Games (oct. 2025) :
      // c'est lui l'éditeur ET l'ayant droit depuis.
      { '@type': 'Organization', '@id': ORGANIZATION_ID, name: 'Major9' },
      {
        '@type': 'Organization',
        '@id': PUBLISHER_ID,
        name: SITE_NAME,
        url: `${CANONICAL_ORIGIN}/`,
        logo: {
          '@type': 'ImageObject',
          url: `${CANONICAL_ORIGIN}${LOGO_PATH}`,
          width: 512,
          height: 512,
        },
      },
    ],
  };
}

/** BreadcrumbList (les URLs doivent déjà être absolues). */
export function buildBreadcrumbJsonLd(
  items: ReadonlyArray<{ name: string; url: string }>,
): JsonLdNode {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

/**
 * Fiche perso, liée au VideoGame Outerplane. `Person` couvre les personnages
 * fictifs ; schema.org n'a pas de type « personnage de jeu ».
 */
export function buildCharacterJsonLd(opts: {
  lang: Lang;
  path: string;
  name: string;
  description: string;
  image?: string;
}): JsonLdNode {
  const safeLang = normalizeLang(opts.lang);
  const url = buildUrl(safeLang, opts.path);
  const node: JsonLdNode = {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: opts.name,
    description: opts.description,
    url,
    subjectOf: [
      { '@id': VIDEOGAME_ID },
      {
        '@type': 'WebPage',
        '@id': url,
        inLanguage: LANGUAGES[safeLang].htmlLang,
        isPartOf: { '@id': WEBSITE_ID },
      },
    ],
  };
  const img = absImage(opts.image);
  if (img) node.image = img;
  return node;
}

/** ItemList pour une liste ordonnée/curée (persos, tier lists…). */
export function buildItemListJsonLd(opts: {
  name: string;
  description?: string;
  url?: string;
  items: ReadonlyArray<{ name: string; url: string }>;
  itemListOrder?: 'Ascending' | 'Descending' | 'Unordered';
}): JsonLdNode {
  const node: JsonLdNode = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: opts.name,
    numberOfItems: opts.items.length,
    itemListOrder:
      opts.itemListOrder === 'Unordered'
        ? 'https://schema.org/ItemListUnordered'
        : `https://schema.org/ItemListOrder${opts.itemListOrder ?? 'Ascending'}`,
    itemListElement: opts.items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      url: item.url,
    })),
  };
  if (opts.description) node.description = opts.description;
  if (opts.url) node.url = opts.url;
  return node;
}

/**
 * VideoObject pour une vidéo embed. Google EXIGE `uploadDate` + `thumbnailUrl` :
 * on renvoie `null` si l'un manque (mieux vaut ne rien émettre qu'un schéma
 * invalide). Miniature dérivable pour YouTube ; sinon fournir `thumbnail`.
 */
export function buildVideoObjectJsonLd(opts: {
  platform: 'youtube' | 'twitch' | 'bilibili';
  id: string;
  title: string;
  author?: string;
  uploadDate?: string;
  thumbnail?: string;
}): JsonLdNode | null {
  let embedUrl: string;
  let contentUrl: string | undefined;
  let thumbnailUrl: string | undefined = opts.thumbnail;
  switch (opts.platform) {
    case 'youtube':
      embedUrl = `https://www.youtube.com/embed/${opts.id}`;
      contentUrl = `https://www.youtube.com/watch?v=${opts.id}`;
      thumbnailUrl ??= `https://i.ytimg.com/vi/${opts.id}/hqdefault.jpg`;
      break;
    case 'twitch':
      embedUrl = `https://player.twitch.tv/?video=${opts.id}`;
      contentUrl = `https://www.twitch.tv/videos/${opts.id.replace(/^v/, '')}`;
      break;
    case 'bilibili':
      embedUrl = `https://player.bilibili.com/player.html?bvid=${opts.id}`;
      contentUrl = `https://www.bilibili.com/video/${opts.id}`;
      break;
  }
  // Champs requis par Google absents → pas de schéma (évite un JSON-LD invalide).
  if (!opts.uploadDate || !thumbnailUrl) return null;

  const node: JsonLdNode = {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name: opts.title,
    description: opts.title,
    embedUrl,
    thumbnailUrl,
    uploadDate: opts.uploadDate,
  };
  if (contentUrl) node.contentUrl = contentUrl;
  if (opts.author) node.author = { '@type': 'Person', name: opts.author };
  return node;
}

/** Article (guides) : auteur, dates, image — lié au WebSite via isPartOf. */
export function buildArticleJsonLd(opts: {
  lang: Lang;
  path: string;
  headline: string;
  description: string;
  author: string;
  /** Date ISO `YYYY-MM-DD` de dernière mise à jour éditoriale. */
  dateModified: string;
  /** Date ISO de publication ; à défaut, on retombe sur `dateModified` (on ne
   * track pas de date de création séparée — un guide neuf a les deux égales). */
  datePublished?: string;
  image?: string;
}): JsonLdNode {
  const safeLang = normalizeLang(opts.lang);
  const url = buildUrl(safeLang, opts.path);
  const node: JsonLdNode = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: opts.headline,
    description: opts.description,
    author: { '@type': 'Person', name: opts.author },
    publisher: { '@id': PUBLISHER_ID },
    datePublished: opts.datePublished ?? opts.dateModified,
    dateModified: opts.dateModified,
    inLanguage: LANGUAGES[safeLang].htmlLang,
    mainEntityOfPage: { '@type': 'WebPage', '@id': url, isPartOf: { '@id': WEBSITE_ID } },
    about: { '@id': VIDEOGAME_ID },
  };
  const img = absImage(opts.image);
  if (img) node.image = img;
  return node;
}

/** FAQPage — repris volontiers par les moteurs génératifs et Google (rich-result). */
export function buildFaqJsonLd(
  items: ReadonlyArray<{ question: string; answer: string }>,
): JsonLdNode {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((i) => ({
      '@type': 'Question',
      name: i.question,
      acceptedAnswer: { '@type': 'Answer', text: i.answer },
    })),
  };
}
