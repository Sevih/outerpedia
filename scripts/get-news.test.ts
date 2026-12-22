/**
 * `pnpm getNews` de bout en bout : le VRAI script, dans son processus, lancé
 * depuis un dépôt git temporaire. Seul `fetch` est remplacé (préchargé par
 * `--import`) : ni le serveur d'annonces, ni ce dépôt-ci ne sont touchés.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';

const HOST = 'https://annoucements.outerplane.major7.kr';
const POSTS = 'data/patch-notes/posts.json';
const CATEGORY = { en: 11, kr: 26, jp: 28 };

interface Post {
  id: number;
  date: string;
  modified: string;
  slug: string;
  lang: string;
  type: string;
  title: string;
  content: string;
}
const wp = (id: number, title: string, content: string, modified = '2026-12-20T10:00:00') => ({
  id,
  date: '2026-12-20T09:00:00',
  modified,
  slug: `post-${id}`,
  title: { rendered: title },
  content: { rendered: content },
  categories: [20],
});
const known = (id: number, lang: string, over: Partial<Post> = {}): Post => ({
  id,
  date: '2026-12-01',
  modified: '2026-12-01T10:00:00',
  slug: `post-${id}`,
  lang,
  type: 'update',
  title: `Old ${id}`,
  content: `<p>Old ${id}</p>`,
  ...over,
});

const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

function site() {
  const root = mkdtempSync(join(tmpdir(), 'get-news-'));
  roots.push(root);
  const git = (...args: string[]) => {
    const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(r.stderr);
    return r.stdout.trim();
  };
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'banc@example.com');
  git('config', 'user.name', 'banc');
  git('config', 'commit.gpgsign', 'false');
  git('commit', '-q', '--allow-empty', '-m', 'départ');
  const write = (path: string, body: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), body);
  };
  /** Un tour : `lists` par langue (un nombre : ce statut HTTP), `images` par URL. Une URL non prévue rend 404. */
  const run = (
    lists: Partial<Record<keyof typeof CATEGORY, unknown[] | number>>,
    images: Record<string, Buffer> = {},
    ...args: string[]
  ) => {
    const byCategory = Object.fromEntries(
      Object.entries(lists).map(([l, v]) => [CATEGORY[l as keyof typeof CATEGORY], v]),
    );
    const pics = Object.fromEntries(
      Object.entries(images).map(([u, b]) => [u, b.toString('base64')]),
    );
    write(
      '.banc/fetch.mjs',
      `import { appendFileSync } from 'node:fs';
const lists = ${JSON.stringify(byCategory)};
const pics = ${JSON.stringify(pics)};
globalThis.fetch = async (input) => {
  const url = String(input);
  appendFileSync('.banc/asked', url + '\\n');
  const at = new URL(url);
  if (at.pathname.endsWith('/wp/v2/posts')) {
    const list = lists[at.searchParams.get('categories')] ?? [];
    return typeof list === 'number' ? new Response('non', { status: list }) : Response.json(list);
  }
  return pics[url] ? new Response(Buffer.from(pics[url], 'base64')) : new Response('', { status: 404 });
};
`,
    );
    write('.banc/asked', '');
    const r = spawnSync(
      process.execPath,
      [
        '--import',
        import.meta.resolve('tsx'),
        '--import',
        pathToFileURL(join(root, '.banc/fetch.mjs')).href,
        resolve(import.meta.dirname, 'get-news.ts'),
        ...args,
      ],
      { cwd: root, encoding: 'utf8', timeout: 60_000 },
    );
    return {
      code: r.status,
      out: `${r.stdout}${r.stderr}`,
      asked: readFileSync(join(root, '.banc/asked'), 'utf8').trim().split('\n'),
    };
  };
  return {
    root,
    git,
    run,
    seed: (posts: Post[]) => {
      write(POSTS, `${JSON.stringify({ posts }, null, 2)}\n`);
      git('add', '--', POSTS);
      git('commit', '-q', '-m', 'corpus');
    },
    write,
    raw: () => readFileSync(join(root, POSTS), 'utf8'),
    posts: () => (JSON.parse(readFileSync(join(root, POSTS), 'utf8')) as { posts: Post[] }).posts,
  };
}

const png = () =>
  sharp({ create: { width: 4, height: 4, channels: 3, background: '#c33' } })
    .png()
    .toBuffer();

describe('getNews, le script entier', { timeout: 90_000 }, () => {
  it('premier tour : posts et image rangés, buffs déduits, un commit ; relancé, rien ne bouge', async () => {
    const s = site();
    const url = `${HOST}/wp-content/uploads/a.png`;
    const lists = {
      en: [
        wp(1, 'Patch &#8211; Note', `<p class="wp-x">Hi</p><img class="wp-1" src="${url}">`),
        wp(
          2,
          'In-game Buff Event',
          '<table><tr><td>Date</td><td>Day</td><td>Buff</td></tr><tr><td>12/24</td><td>Thu</td><td>Ark Raid x2</td></tr></table>',
        ),
      ],
      kr: [wp(3, 'KR', '<p>kr</p>')],
      jp: [],
    };
    const first = s.run(lists, { [url]: await png() });
    expect(first.code, first.out).toBe(0);
    expect(s.posts().map((p) => [p.id, p.lang, p.type, p.date, p.title])).toEqual([
      [1, 'en', 'update', '2026-12-20', 'Patch – Note'],
      [2, 'en', 'update', '2026-12-20', 'In-game Buff Event'],
      [3, 'kr', 'update', '2026-12-20', 'KR'],
    ]);
    const image = /\/(images\/patch-notes\/[0-9a-f]{16}\.webp)/.exec(s.posts()[0].content)?.[1];
    expect(existsSync(join(s.root, '.assets-staging', image!))).toBe(true);
    expect(s.posts()[0].content).not.toContain('class=');
    expect(
      JSON.parse(readFileSync(join(s.root, 'data/patch-notes/buff-events.json'), 'utf8')),
    ).toEqual({ schedule: [{ date: '2026-12-24', type: 'ark-raid', raw: 'Ark Raid x2' }] });
    expect(s.git('show', '--name-only', '--format=%s', 'HEAD').split('\n')).toEqual([
      'chore(news): notes de patch',
      '',
      'data/patch-notes/buff-events.json',
      'data/patch-notes/posts.json',
    ]);

    const head = s.git('rev-parse', 'HEAD');
    const again = s.run(lists, {});
    expect(again.code).toBe(0);
    expect(again.out).toContain('0 new, 0 updated), 0 images');
    expect(again.out).toContain('aucun changement');
    // Ancré sur le dernier post de la langue ; l'image rangée n'est pas redemandée.
    expect(again.asked[0]).toContain('modified_after=2026-12-20T00:00:00');
    expect(again.asked).not.toContain(url);
    expect(s.git('rev-parse', 'HEAD')).toBe(head);
  });

  it('une langue en échec : ses posts restent, les autres sont écrites, code 1', () => {
    const s = site();
    s.seed([known(1, 'en'), known(3, 'kr')]);
    const r = s.run({ en: 403, kr: [wp(3, 'KR new', '<p>new</p>')], jp: [] });
    expect(r.code).toBe(1);
    expect(r.out).toContain('ÉCHEC pour en');
    expect(r.out).toContain('Langues à jour : kr, jp.');
    expect(s.posts().map((p) => [p.id, p.title])).toEqual([
      [3, 'KR new'],
      [1, 'Old 1'],
    ]);
  });

  it('une image ratée garde son adresse, et le tour suivant la reprend', async () => {
    const s = site();
    const url = `${HOST}/wp-content/uploads/late.png`;
    const lists = { en: [wp(1, 'A', `<p>x</p><img src="${url}">`)] };
    const missed = s.run(lists);
    expect(missed.code).toBe(0);
    expect(missed.out).toContain('image à reprendre au prochain tour');
    expect(s.posts()[0].content).toContain(url);
    const caught = s.run(lists, { [url]: await png() });
    expect(caught.out).toContain('1 reprise(s), 0 encore à reprendre');
    expect(s.posts()[0].content).toMatch(/\/images\/patch-notes\/[0-9a-f]{16}\.webp/);
  });

  it('`--no-commit` écrit sans committer ; un `posts.json` illisible arrête tout sans y toucher', () => {
    const s = site();
    const head = s.git('rev-parse', 'HEAD');
    expect(s.run({ en: [wp(1, 'A', '<p>a</p>')] }, {}, '--no-commit').code).toBe(0);
    expect(s.posts()).toHaveLength(1);
    expect(s.git('rev-parse', 'HEAD')).toBe(head);

    s.write(POSTS, '{ cassé');
    const r = s.run({ en: [wp(1, 'A', '<p>a</p>')] });
    expect(r.code).toBe(1);
    expect(s.raw()).toBe('{ cassé');
    expect(r.asked).toEqual(['']);
  });
});
