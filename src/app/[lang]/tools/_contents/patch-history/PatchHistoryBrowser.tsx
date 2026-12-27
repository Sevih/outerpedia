'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { FilterPill } from '@/components/character/filters/FilterPill';
import { prefixAssetSrcs } from '@/lib/images';
import { loadLegacyPosts } from '@/lib/data/patch-legacy';
import { decodeUrlPart } from '@/lib/url-hash';

export type Era = 'major9' | 'smilegate';

/**
 * Un post scrapé (major9 : getNews ; legacy : archive Stove figée). Les posts
 * major9 arrivent SANS `content` : il se demande à `/api/patch-notes`.
 */
export interface PatchPost {
  id: number | string;
  date: string;
  slug: string;
  type: string;
  title: string;
  content?: string;
}

export interface PatchHistoryLabels {
  eras: Record<Era, string>;
  /** Libellés de type (les 12, deux ères confondues). */
  types: Record<string, string>;
  all: string;
  search: string;
  loading: string;
  /** Texte ou archive non reçus : message, et bouton pour les redemander. */
  loadError: string;
  retry: string;
  noResults: string;
  zhFallback: string;
  legacyEnOnly: string;
}

const MAJOR9_TYPES = ['update', 'notice', 'event', 'devnote', 'known-issue'];
const LEGACY_TYPES = [
  'patchnotes',
  'event',
  'developer-notes',
  'compendium',
  'media-archives',
  'official-4-cut-cartoon',
  'probabilities',
  'world-introduction',
];

/** Couleur de badge par type (couleurs de donnée, palette conservée). */
const TYPE_COLORS: Record<string, string> = {
  update: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
  notice: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  event: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
  devnote: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
  'known-issue': 'bg-red-500/20 text-red-300 border-red-500/30',
  patchnotes: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
  'developer-notes': 'bg-purple-500/20 text-purple-300 border-purple-500/30',
  compendium: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
  'media-archives': 'bg-pink-500/20 text-pink-300 border-pink-500/30',
  'official-4-cut-cartoon': 'bg-orange-500/20 text-orange-300 border-orange-500/30',
  probabilities: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
  'world-introduction': 'bg-teal-500/20 text-teal-300 border-teal-500/30',
};

const POSTS_PER_PAGE = 10;

// L'archive legacy (2,8 Mo, EN only, figée) n'est PAS dans le bundle initial :
// chunk séparé chargé au premier passage sur l'ère Smilegate (ou via un hash
// qui y pointe). Promesse mémoïsée — un seul fetch quoi qu'il arrive.
let legacyPromise: Promise<PatchPost[]> | null = null;
function loadLegacy(): Promise<PatchPost[]> {
  legacyPromise ??= loadLegacyPosts().catch((err: unknown) => {
    legacyPromise = null; // réseau coupé : redemandée au prochain passage sur l'ère
    throw err;
  });
  return legacyPromise;
}

/** Les seules entités HTML des posts (relevé des deux corpus). */
const ENTITIES: Record<string, string> = {
  '&nbsp;': ' ',
  '&gt;': '>',
  '&lt;': '<',
  '&quot;': '"',
  '&amp;': '&',
};
const textOf = (html: string) =>
  html.replace(/<[^>]*>/g, '').replace(/&(?:nbsp|gt|lt|quot|amp);/g, (e) => ENTITIES[e]);

/** Texte des posts major9 : un post (ouverture) ou toute la langue (recherche). */
async function fetchContents(
  lang: string,
  id?: PatchPost['id'],
): Promise<Record<string, string> | null> {
  const qs = new URLSearchParams({ lang });
  if (id !== undefined) qs.set('id', String(id));
  try {
    const r = await fetch(`/api/patch-notes?${qs}`);
    if (!r.ok) return null;
    const body = (await r.json()) as { content?: string; contents?: Record<string, string> };
    return id !== undefined ? { [String(id)]: body.content ?? '' } : (body.contents ?? null);
  } catch {
    return null;
  }
}

/** Où montrer un post : le filtre du lien reste s'il le laisse voir, sinon il tombe. */
function placeOf(list: PatchPost[], post: PatchPost, urlType: string | null) {
  const type = post.type === urlType ? urlType : null;
  const shown = type ? list.filter((p) => p.type === type) : list;
  return { type, page: Math.floor(shown.indexOf(post) / POSTS_PER_PAGE) + 1 };
}

/** Chargement en échec : le dire, et permettre de redemander. */
function LoadFailed({ labels, onRetry }: { labels: PatchHistoryLabels; onRetry: () => void }) {
  return (
    <>
      <p className="mb-3">{labels.loadError}</p>
      <button
        type="button"
        onClick={onRetry}
        className="border-line-subtle hover:text-content-strong cursor-pointer rounded-lg border px-4 py-2 transition"
      >
        {labels.retry}
      </button>
    </>
  );
}

/**
 * Historique des patch notes (porté tel quel) : deux ères — Major9 (scrape getNews,
 * langue courante) et Smilegate (archive Stove EN, chargée à la demande) —
 * filtre par type, recherche titre+contenu, pagination, posts dépliables
 * (HTML WordPress stocké, `src` préfixés à l'affichage). L'URL porte l'état
 * partageable : `?era=&type=` + `#slug` (auto-dépliage au chargement).
 */
export function PatchHistoryBrowser({
  posts,
  postsLang,
  labels,
  fallbackToEn,
  isEn,
}: {
  /** Posts major9 de la langue courante (déjà filtrés côté serveur), sans texte. */
  posts: PatchPost[];
  /** Langue de ces posts (en, jp ou kr), pour en demander le texte. */
  postsLang: string;
  labels: PatchHistoryLabels;
  /** La langue du site n'a pas de posts (zh, fr) : on sert l'anglais. */
  fallbackToEn: boolean;
  isEn: boolean;
}) {
  const [era, setEra] = useState<Era>('major9');
  const [legacy, setLegacy] = useState<PatchPost[] | null>(null);
  const [typeFilter, setTypeFilter] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const query = useDeferredValue(q);
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<number | string | null>(null);
  // Texte des posts major9 déjà reçus, par id ; `allContents` dit si toute la
  // langue l'est (recherche dans le texte possible).
  const [contents, setContents] = useState<Record<string, string>>({});
  const [allContents, setAllContents] = useState(false);
  const allRequested = useRef(false);

  // Hydratation depuis l'URL (?era=&type= + #slug) : le rendu serveur part de
  // l'état par défaut, l'état partagé s'applique au montage (une seule fois —
  // même patron que TierListBrowser).
  const hydrated = useRef(false);
  useEffect(() => {
    if (hydrated.current) return;
    hydrated.current = true;
    const params = new URLSearchParams(window.location.search);
    const urlEra: Era = params.get('era') === 'smilegate' ? 'smilegate' : 'major9';
    const urlType = params.get('type');
    const valid = urlEra === 'major9' ? MAJOR9_TYPES : LEGACY_TYPES;
    const hash = decodeUrlPart(window.location.hash.slice(1));
    // Auto-dépliage du post ciblé par le hash : major9 d'abord — un hash connu
    // prime sur ?era/?type (il désigne un post précis).
    const linked = hash ? posts.find((p) => p.slug === hash) : undefined;
    const at = linked && placeOf(posts, linked, urlType);
    setEra(linked ? 'major9' : urlEra);
    setTypeFilter(at ? at.type : urlType && valid.includes(urlType) ? urlType : null);
    setPage(at ? at.page : 1);
    setExpandedId(linked ? linked.id : null);
    if (linked || !hash) return;
    // Introuvable en major9 : le hash peut cibler l'archive legacy.
    void loadLegacy().then(
      (lg) => {
        setLegacy(lg);
        const post = lg.find((p) => p.slug === hash);
        if (!post) return;
        const { type, page } = placeOf(lg, post, urlType);
        setEra('smilegate');
        setTypeFilter(type);
        setPage(page);
        setExpandedId(post.id);
      },
      () => {},
    );
  }, [posts]);

  // Archive Smilegate, dès que son ère est ouverte : clic, lien partagé
  // `?era=smilegate` ou rechargement.
  const [legacyFailed, setLegacyFailed] = useState(false);
  const [legacyAttempt, setLegacyAttempt] = useState(0);
  useEffect(() => {
    if (era === 'smilegate' && legacy === null)
      void loadLegacy().then(setLegacy, () => setLegacyFailed(true));
  }, [era, legacy, legacyAttempt]);
  // Chaque nouvelle demande repart de « Loading… », pas de l'échec précédent
  // (R-424) ; le compteur la relance même si l'ère était déjà ouverte.
  const requestLegacy = () => {
    setLegacyFailed(false);
    setLegacyAttempt((n) => n + 1);
  };

  // Texte du post ouvert (clic ou `#slug`), s'il manque : un seul post demandé.
  const [contentError, setContentError] = useState<PatchPost['id'] | null>(null);
  const [contentAttempt, setContentAttempt] = useState(0);
  const retryContent = () => {
    setContentError(null);
    setContentAttempt((n) => n + 1);
  };
  useEffect(() => {
    if (era !== 'major9' || expandedId === null || contents[String(expandedId)] !== undefined)
      return;
    let live = true;
    void fetchContents(postsLang, expandedId).then((got) => {
      if (!live) return;
      if (got) setContents((c) => ({ ...c, ...got }));
      else setContentError(expandedId);
    });
    return () => {
      live = false;
    };
  }, [era, expandedId, contents, postsLang, contentAttempt]);

  // Recherche : titres tout de suite, texte dès que toute la langue est reçue
  // (une seule demande ; refaite à la frappe suivante si elle a échoué, d'où
  // `query` dans les dépendances, ou au bouton). Après un échec, un message : la
  // recherche porte sur les titres jusqu'à la reprise.
  const searching = query.trim() !== '';
  const [allFailed, setAllFailed] = useState(false);
  const [allAttempt, setAllAttempt] = useState(0);
  useEffect(() => {
    if (era !== 'major9' || !searching || allContents || allRequested.current) return;
    allRequested.current = true;
    void fetchContents(postsLang).then((got) => {
      if (!got) {
        allRequested.current = false;
        setAllFailed(true);
        return;
      }
      setContents((c) => ({ ...c, ...got }));
      setAllContents(true);
    });
  }, [era, searching, query, allContents, postsLang, allAttempt]);

  const updateUrl = (newEra: Era, newType: string | null, hash?: string) => {
    const params = new URLSearchParams();
    if (newEra !== 'major9') params.set('era', newEra);
    if (newType) params.set('type', newType);
    const qs = params.toString();
    history.replaceState(
      null,
      '',
      window.location.pathname + (qs ? `?${qs}` : '') + (hash ?? window.location.hash),
    );
  };

  const switchEra = (e: Era) => {
    setEra(e);
    if (e === 'smilegate') requestLegacy();
    setTypeFilter(null);
    setQ('');
    setExpandedId(null);
    setPage(1);
    updateUrl(e, null, '');
  };

  const toggleType = (type: string | null) => {
    const next = type === typeFilter ? null : type;
    setTypeFilter(next);
    setPage(1);
    updateUrl(era, next);
  };

  const toggleExpand = (post: PatchPost) => {
    const collapsing = expandedId === post.id;
    setContentError(null); // réessai à la réouverture
    setExpandedId(collapsing ? null : post.id);
    updateUrl(era, typeFilter, collapsing ? '' : `#${post.slug}`);
  };

  const currentTypes = era === 'major9' ? MAJOR9_TYPES : LEGACY_TYPES;
  const legacyLoading = era === 'smilegate' && legacy === null;

  // Texte nu par post, calculé UNE fois par liste : le strip HTML sur 2,8 Mo
  // (archive legacy) se refaisait à chaque frappe de la recherche. Un post
  // major9 dont le texte n'est pas encore là se cherche sur son titre.
  const plainText = useMemo(() => {
    const m = new Map<PatchPost['id'], string>();
    for (const p of [...posts, ...(legacy ?? [])]) {
      const html = p.content ?? contents[String(p.id)] ?? '';
      m.set(p.id, `${p.title}\n${textOf(html)}`.toLowerCase());
    }
    return m;
  }, [posts, legacy, contents]);

  const filtered = useMemo(() => {
    let list = era === 'major9' ? posts : (legacy ?? []);
    if (typeFilter) list = list.filter((p) => p.type === typeFilter);
    const needle = query.trim().toLowerCase();
    if (needle) list = list.filter((p) => (plainText.get(p.id) ?? '').includes(needle));
    return list;
  }, [era, posts, legacy, typeFilter, query, plainText]);

  const totalPages = Math.ceil(filtered.length / POSTS_PER_PAGE);
  const pagePosts = filtered.slice((page - 1) * POSTS_PER_PAGE, page * POSTS_PER_PAGE);
  // Fenêtre de pagination glissante (10 numéros max autour de la page courante).
  let windowStart = Math.max(1, page - 4);
  if (Math.min(totalPages, windowStart + 9) - windowStart < 9)
    windowStart = Math.max(1, Math.min(totalPages, windowStart + 9) - 9);
  const pageNumbers = Array.from({ length: Math.min(totalPages, 10) }, (_, i) => windowStart + i);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Ères */}
      <div className="flex justify-center gap-2">
        {(['major9', 'smilegate'] as const).map((e) => (
          <FilterPill key={e} active={era === e} onClick={() => switchEra(e)} className="h-9 px-4">
            {labels.eras[e]}
          </FilterPill>
        ))}
      </div>

      {/* Bandeaux de langue */}
      {fallbackToEn && era === 'major9' && (
        <div className="border-warn/30 bg-warn/10 text-warn rounded-lg border px-4 py-3 text-center text-sm">
          {labels.zhFallback}
        </div>
      )}
      {era === 'smilegate' && !isEn && (
        <div className="border-warn/30 bg-warn/10 text-warn rounded-lg border px-4 py-3 text-center text-sm">
          {labels.legacyEnOnly}
        </div>
      )}

      {/* Recherche */}
      <input
        type="text"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setPage(1);
        }}
        placeholder={labels.search}
        className="border-line-subtle bg-surface-sunken/70 text-content placeholder:text-content-subtle focus:border-accent w-full rounded-lg border px-4 py-2.5 text-sm focus:outline-none"
      />

      {era === 'major9' && searching && !allContents && (
        <p role="status" className="text-content-subtle -mt-3 text-xs">
          {allFailed ? (
            <>
              {labels.loadError}{' '}
              <button
                type="button"
                onClick={() => {
                  setAllFailed(false);
                  setAllAttempt((n) => n + 1);
                }}
                className="hover:text-content-strong cursor-pointer underline"
              >
                {labels.retry}
              </button>
            </>
          ) : (
            labels.loading
          )}
        </p>
      )}

      {/* Types */}
      <div className="flex flex-wrap justify-center gap-2">
        <FilterPill
          active={typeFilter === null}
          onClick={() => toggleType(null)}
          className="h-8 px-3"
        >
          {labels.all}
        </FilterPill>
        {currentTypes.map((type) => (
          <FilterPill
            key={type}
            active={typeFilter === type}
            onClick={() => toggleType(type)}
            className="h-8 px-3"
          >
            {labels.types[type] ?? type}
          </FilterPill>
        ))}
      </div>

      {/* Liste */}
      <div className="space-y-3">
        {legacyLoading && (
          <div role="status" className="text-content-subtle py-12 text-center">
            {legacyFailed ? <LoadFailed labels={labels} onRetry={requestLegacy} /> : labels.loading}
          </div>
        )}
        {pagePosts.map((post) => {
          const html = post.content ?? contents[String(post.id)];
          return (
            <article
              key={post.id}
              className="border-line-subtle bg-surface-raised/50 rounded-lg border"
            >
              <button
                type="button"
                onClick={() => toggleExpand(post)}
                aria-expanded={expandedId === post.id}
                className="hover:bg-surface-overlay/30 flex w-full cursor-pointer flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 text-left transition"
              >
                <span
                  className={`shrink-0 rounded border px-2 py-0.5 text-xs font-medium ${
                    TYPE_COLORS[post.type] ??
                    'bg-surface-sunken/50 text-content-muted border-line-subtle'
                  }`}
                >
                  {labels.types[post.type] ?? post.type}
                </span>
                {/* Petit écran : le titre prend sa propre ligne, sous le type et la date. */}
                <span className="text-content order-last min-w-0 basis-full text-sm sm:order-0 sm:flex-1 sm:basis-0 sm:truncate">
                  {post.title}
                </span>
                <time className="text-content-subtle ml-auto shrink-0 text-xs sm:ml-0">
                  {post.date}
                </time>
                <svg
                  className={`text-content-subtle h-4 w-4 shrink-0 transition-transform ${expandedId === post.id ? 'rotate-180' : ''}`}
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              {expandedId === post.id && (
                <div className="border-line-subtle border-t px-4 py-4">
                  {html !== undefined ? (
                    <div
                      className="patch-note-content"
                      // HTML WordPress scrapé par NOS scripts (donnée committée du
                      // repo) ; les `src` relatifs pointent la base d'assets.
                      dangerouslySetInnerHTML={{ __html: prefixAssetSrcs(html) }}
                    />
                  ) : (
                    <div role="status" className="text-content-subtle text-center text-sm">
                      {contentError === post.id ? (
                        <LoadFailed labels={labels} onRetry={retryContent} />
                      ) : (
                        labels.loading
                      )}
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}
        {!legacyLoading && filtered.length === 0 && (
          <p role="status" className="text-content-subtle py-12 text-center">
            {labels.noResults}
          </p>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={page === 1}
            onClick={() => setPage((p) => p - 1)}
            className="border-line-subtle text-content-muted hover:bg-surface-raised cursor-pointer rounded border px-3 py-1.5 text-sm transition disabled:cursor-default disabled:opacity-30"
          >
            «
          </button>
          {pageNumbers
            .filter((p) => p <= totalPages)
            .map((p) => (
              <FilterPill
                key={p}
                active={p === page}
                onClick={() => setPage(p)}
                className="h-8 px-3"
              >
                {p}
              </FilterPill>
            ))}
          <button
            type="button"
            disabled={page === totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="border-line-subtle text-content-muted hover:bg-surface-raised cursor-pointer rounded border px-3 py-1.5 text-sm transition disabled:cursor-default disabled:opacity-30"
          >
            »
          </button>
        </div>
      )}
    </div>
  );
}
