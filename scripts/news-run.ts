/**
 * news-run — les règles d'un tour de `getNews`, sans réseau ni disque (tout est
 * injecté) : une langue en échec n'emporte pas les autres, une image ratée est
 * reprise aux tours suivants.
 */
import * as cheerio from 'cheerio';
import { readCuratedJson } from '../datagen/lib/json';

/**
 * Lance chaque langue, même après l'échec d'une autre. `afterFailure` dit à
 * `scrape` que le serveur vient de lâcher : il peut insister moins longtemps.
 */
export async function runLanguages<T>(
  langs: readonly string[],
  scrape: (lang: string, afterFailure: boolean) => Promise<T>,
): Promise<{ done: T[]; failed: { lang: string; error: unknown }[] }> {
  const done: T[] = [];
  const failed: { lang: string; error: unknown }[] = [];
  for (const lang of langs) {
    try {
      done.push(await scrape(lang, failed.length > 0));
    } catch (error) {
      failed.push({ lang, error });
    }
  }
  return { done, failed };
}

/**
 * Le corpus à écrire. Une langue en échec garde EXACTEMENT ses posts d'avant le
 * tour (`original`) : écrire une pagination coupée avancerait son ancre et les
 * posts des pages manquantes ne seraient plus jamais demandés ; et
 * `--force-since` a retiré de `base` des posts qui n'ont pas été relus.
 * L'ordre d'`original` est gardé : le tri par date est stable, un autre ordre
 * réécrirait presque tout `posts.json` sans contenu nouveau (R-294).
 */
export function mergePosts<P extends { id: number; lang: string }>(
  original: readonly P[],
  base: readonly P[],
  scraped: readonly P[],
  failedLangs: ReadonlySet<string>,
): P[] {
  const byId = new Map<number, P>();
  const kept = new Set(base.map((p) => p.id));
  for (const p of original) if (failedLangs.has(p.lang) || kept.has(p.id)) byId.set(p.id, p);
  for (const p of scraped) byId.set(p.id, p);
  return [...byId.values()];
}

/**
 * Les posts déjà là. SEULE l'absence du fichier est un premier tour : illisible
 * (marqueurs de conflit, fichier tronqué), il LÈVE — le prendre pour vide
 * réécrirait le corpus sans les annonces que le serveur ne sert plus.
 */
export function readPosts<P>(path: string): P[] {
  const data = readCuratedJson<{ posts?: P[] }>(path);
  if (data === undefined) return [];
  if (!Array.isArray(data?.posts)) throw new Error(`${path} : pas de liste « posts »`);
  return data.posts;
}

/**
 * Remplace chaque `<video>` par un lien nommé d'après son fichier. Une adresse
 * mal formée ne fait pas échouer le post (donc la langue, à chaque tour) : une
 * relative se lit depuis `base`, un nom indécodable s'affiche brut.
 */
export function linkVideos($: cheerio.CheerioAPI, base: string): void {
  $('video').each((_i, el) => {
    const src = $(el).attr('src');
    if (!src) return;
    let href = src;
    let name = src.split(/[?#]/)[0].split('/').pop() || src;
    try {
      const url = new URL(src, base);
      // Une adresse complète reste écrite comme elle l'est.
      if (!/^[a-z][a-z\d+.-]*:/i.test(src)) href = url.href;
      name = url.pathname.split('/').pop() || name;
      name = decodeURIComponent(name);
    } catch {
      /* l'adresse ou le nom, tels quels */
    }
    const link = $('<a></a>')
      .attr('href', href)
      .attr('target', '_blank')
      .attr('rel', 'noopener noreferrer')
      .attr('class', 'pn-video-link')
      .text(`▶ ${name}`);
    $(el).replaceWith(link);
  });
}

/** L'ancien hôte des annonces n'a plus de DNS ; les mêmes chemins répondent sur le nouveau. */
export function currentImageUrl(url: string): string {
  return url.replace(
    /^https?:\/\/[^/]*\.outerplane\.vagames\.co\.kr\//i,
    'https://annoucements.outerplane.major7.kr/',
  );
}

/** Le serveur n'a pas répondu (connexion, DNS, délai), par opposition à un statut ou une image illisible. */
export const isNetworkError = (e: unknown): boolean =>
  e instanceof TypeError || (e instanceof Error && e.name === 'TimeoutError');

const isRemote = (src: string | undefined): src is string => /^https?:\/\//i.test(src ?? '');

/**
 * Reprend les images restées sur leur URL d'origine : c'est ce `src` distant qui
 * les marque, sans champ de plus dans `posts.json`. Une image déjà rangée n'est
 * jamais redemandée. `fetchImage` rend le nouveau `src` ou jette ; un hôte qui
 * ne répond pas est laissé de côté pour le reste du tour. `max` borne les
 * demandes : le serveur d'annonces coupe les connexions après une rafale
 * (constaté le 22/12/2026), le reste attend les tours suivants.
 */
export async function retryRemoteImages(
  posts: { id: number; content: string }[],
  skipIds: ReadonlySet<number>,
  fetchImage: (url: string) => Promise<string>,
  max = Infinity,
): Promise<{ recovered: number; remaining: number }> {
  const downHosts = new Set<string>();
  let requests = 0;
  let recovered = 0;
  let remaining = 0;
  for (const post of posts) {
    if (skipIds.has(post.id) || !/<img[^>]*\ssrc="https?:/i.test(post.content)) continue;
    const $ = cheerio.load(post.content);
    let changed = false;
    for (const el of $('img').toArray()) {
      const src = $(el).attr('src');
      if (!isRemote(src)) continue;
      let host = '';
      try {
        const url = currentImageUrl(src);
        host = new URL(url).host;
        if (requests >= max || downHosts.has(host)) {
          remaining++;
          continue;
        }
        requests++;
        $(el).attr('src', await fetchImage(url));
        changed = true;
        recovered++;
      } catch (e) {
        if (isNetworkError(e) && host) downHosts.add(host);
        remaining++;
      }
    }
    if (changed) post.content = $('body').html() || '';
  }
  return { recovered, remaining };
}
