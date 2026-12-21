/**
 * Accès aux POSTS de patch notes Major9 (`data/patch-notes/posts.json`, scrape
 * getNews, 6,7 Mo — toutes langues). Serveur : la page n'en passe au client
 * que la liste de la langue courante, sans le texte, que `/api/patch-notes`
 * sert à la demande. L'archive Smilegate a son propre module
 * (`patch-legacy.ts`, chargement à la demande).
 */
import postsData from '@data/patch-notes/posts.json';

/** Un post tel que stocké (HTML WordPress dans `content`). */
export interface PatchNotePost {
  id: number | string;
  date: string;
  slug: string;
  lang: string;
  type: string;
  title: string;
  content: string;
}

const POSTS = (postsData as { posts: PatchNotePost[] }).posts;

/** Langues scrapées ; les autres (zh, fr, es) retombent sur l'anglais. */
const POST_LANGS = ['en', 'jp', 'kr'] as const;
export type PatchPostLang = (typeof POST_LANGS)[number];

/** Langue des posts servis pour une langue du site. */
export function patchPostsLang(lang: string): PatchPostLang {
  return (POST_LANGS as readonly string[]).includes(lang) ? (lang as PatchPostLang) : 'en';
}

/** Posts d'une langue de posts, dans l'ordre du fichier. */
export function getPatchPostsFor(lang: PatchPostLang): PatchNotePost[] {
  return POSTS.filter((p) => p.lang === lang);
}
