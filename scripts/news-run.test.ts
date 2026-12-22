import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it, vi } from 'vitest';
import * as cheerio from 'cheerio';
import {
  currentImageUrl,
  linkVideos,
  mergePosts,
  readPosts,
  retryRemoteImages,
  runLanguages,
} from './news-run';

const post = (id: number, lang: string, title = 'avant') => ({ id, lang, title });
const HOST = 'https://annoucements.outerplane.major7.kr';
const img = (src: string) => `<p>texte</p><img src="${src}" alt="a">`;
const network = () => new TypeError('fetch failed');

describe('runLanguages', () => {
  it('continue après l’échec d’une langue et le nomme', async () => {
    const scrape = vi.fn<(lang: string, afterFailure: boolean) => Promise<string>>(async (lang) => {
      if (lang === 'kr') throw network();
      return lang;
    });
    const out = await runLanguages(['en', 'kr', 'jp'], scrape);
    expect(out.done).toEqual(['en', 'jp']);
    expect(out.failed.map((f) => f.lang)).toEqual(['kr']);
    expect(scrape.mock.calls.map((c) => c[1])).toEqual([false, false, true]);
  });
});

describe('mergePosts', () => {
  it('écrit les langues réussies, laisse la langue en échec telle quelle', () => {
    const original = [post(1, 'en'), post(2, 'jp')];
    const out = mergePosts(
      original,
      original,
      [post(1, 'en', 'édité'), post(3, 'en')],
      new Set(['jp']),
    );
    expect(out).toHaveLength(3);
    expect(out).toContainEqual(post(1, 'en', 'édité'));
    expect(out).toContainEqual(post(2, 'jp'));
    expect(out).toContainEqual(post(3, 'en'));
  });

  it('garde l’ordre d’origine, quelle que soit la langue en échec (R-294)', () => {
    const original = [post(1, 'en'), post(2, 'kr'), post(3, 'jp'), post(4, 'en'), post(5, 'kr')];
    for (const failed of [[], ['en'], ['kr'], ['jp'], ['en', 'kr', 'jp']])
      expect(mergePosts(original, original, [], new Set(failed))).toEqual(original);
    // Un post réédité garde sa place, un nouveau vient à la fin.
    expect(
      mergePosts(original, original, [post(2, 'kr', 'édité'), post(6, 'kr')], new Set(['en'])).map(
        (p) => p.id,
      ),
    ).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('--force-since : rend à la langue en échec les posts retirés, pas aux autres', () => {
    const original = [post(1, 'en'), post(2, 'jp')];
    expect(mergePosts(original, [], [], new Set(['jp']))).toEqual([post(2, 'jp')]);
  });
});

describe('retryRemoteImages', () => {
  it('reprend une image restée distante, sans redemander les images rangées', async () => {
    const posts = [
      { id: 1, content: img('/images/patch-notes/a.webp') },
      { id: 2, content: img(`${HOST}/b.png`) },
    ];
    const fetchImage = vi.fn(async () => '/images/patch-notes/b.webp');
    expect(await retryRemoteImages(posts, new Set(), fetchImage)).toEqual({
      recovered: 1,
      remaining: 0,
    });
    expect(fetchImage.mock.calls).toEqual([[`${HOST}/b.png`]]);
    expect(posts[1].content).toBe(img('/images/patch-notes/b.webp'));
    // Tour suivant : plus rien à demander.
    await retryRemoteImages(posts, new Set(), fetchImage);
    expect(fetchImage).toHaveBeenCalledTimes(1);
  });

  it('un nouvel échec garde l’URL d’origine, pour le tour suivant', async () => {
    const posts = [{ id: 1, content: img(`${HOST}/b.png`) }];
    const out = await retryRemoteImages(posts, new Set(), async () => {
      throw new Error('HTTP 404');
    });
    expect(out).toEqual({ recovered: 0, remaining: 1 });
    expect(posts[0].content).toBe(img(`${HOST}/b.png`));
  });

  it('hôte muet : une seule demande par tour, les autres hôtes continuent', async () => {
    const posts = [
      { id: 1, content: img(`${HOST}/a.png`) + img(`${HOST}/b.png`) },
      { id: 2, content: img('https://ailleurs.test/c.png') },
    ];
    const fetchImage = vi.fn(async (url: string) => {
      if (url.startsWith(HOST)) throw network();
      return '/images/patch-notes/c.webp';
    });
    expect(await retryRemoteImages(posts, new Set(), fetchImage)).toEqual({
      recovered: 1,
      remaining: 2,
    });
    expect(fetchImage).toHaveBeenCalledTimes(2);
  });

  it('un 404 n’arrête pas l’hôte ; un post traité dans ce tour n’est pas repris', async () => {
    const posts = [
      { id: 1, content: img(`${HOST}/a.png`) },
      { id: 2, content: img(`${HOST}/b.png`) },
      { id: 3, content: img(`${HOST}/c.png`) },
    ];
    const fetchImage = vi.fn<(url: string) => Promise<string>>(async () => {
      throw new Error('HTTP 404');
    });
    await retryRemoteImages(posts, new Set([3]), fetchImage);
    expect(fetchImage).toHaveBeenCalledTimes(2);
  });

  it('au plus `max` demandes par tour, le reste compté à reprendre', async () => {
    const posts = [1, 2, 3].map((id) => ({ id, content: img(`${HOST}/${id}.png`) }));
    const fetchImage = vi.fn(async () => '/images/patch-notes/x.webp');
    expect(await retryRemoteImages(posts, new Set(), fetchImage, 2)).toEqual({
      recovered: 2,
      remaining: 1,
    });
    expect(fetchImage).toHaveBeenCalledTimes(2);
  });

  it('l’ancien hôte passe au nouveau', () => {
    expect(currentImageUrl('http://annoucements.outerplane.vagames.co.kr/wp/x.png')).toBe(
      `${HOST}/wp/x.png`,
    );
    expect(currentImageUrl('https://ailleurs.test/x.png')).toBe('https://ailleurs.test/x.png');
  });
});

describe('linkVideos', () => {
  const linked = (src: string) => {
    const $ = cheerio.load(`<video src="${src}"></video>`);
    linkVideos($, `${HOST}/wp-json/wp/v2/posts`);
    return [$('a').attr('href'), $('a').text()];
  };

  it('le lien porte le nom du fichier, décodé ; l’adresse ne bouge pas', () => {
    expect(linked(`${HOST}/wp/%EC%88%98.mp4`)).toEqual([`${HOST}/wp/%EC%88%98.mp4`, '▶ 수.mp4']);
  });

  it('une adresse relative, un « % » isolé, une adresse illisible : un lien, jamais une erreur', () => {
    expect(linked('/wp/a.mp4')).toEqual([`${HOST}/wp/a.mp4`, '▶ a.mp4']);
    expect(linked(`${HOST}/wp/100%.mp4`)).toEqual([`${HOST}/wp/100%.mp4`, '▶ 100%.mp4']);
    expect(linked('http://[/b.mp4')).toEqual(['http://[/b.mp4', '▶ b.mp4']);
  });
});

describe('readPosts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'news-'));
  afterAll(() => rmSync(dir, { recursive: true }));
  const file = (content: string) => {
    const path = join(dir, 'posts.json');
    writeFileSync(path, content);
    return path;
  };

  it('absent : un premier tour ; présent : ses posts', () => {
    expect(readPosts(join(dir, 'rien.json'))).toEqual([]);
    expect(readPosts(file('{"posts":[{"id":1}]}'))).toEqual([{ id: 1 }]);
  });

  it('illisible ou sans liste : lève, le corpus n’est pas réécrit de zéro', () => {
    expect(() => readPosts(file('<<<<<<< HEAD\n{"posts":[]}'))).toThrow(/JSON invalide/);
    expect(() => readPosts(file('{}'))).toThrow(/pas de liste/);
  });
});
