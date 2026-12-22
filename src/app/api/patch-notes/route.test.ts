import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { getPatchPostsFor } from '@/lib/data/patch-posts';
import { GET } from './route';

const get = (qs: string) => GET(new NextRequest(`https://outerpedia.test/api/patch-notes?${qs}`));

describe('/api/patch-notes', () => {
  it('un post : son contenu, dans la langue demandée', async () => {
    const post = getPatchPostsFor('jp')[0];
    const r = get(`lang=jp&id=${post.id}`);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ content: post.content });
  });

  it('toute une langue : un contenu par post de cette langue', async () => {
    const posts = getPatchPostsFor('kr');
    const { contents } = (await get('lang=kr').json()) as { contents: Record<string, string> };
    expect(Object.keys(contents)).toHaveLength(posts.length);
    expect(contents[String(posts[1].id)]).toBe(posts[1].content);
  });

  it("une langue sans posts propres retombe sur l'anglais", async () => {
    const post = getPatchPostsFor('en')[0];
    expect(await get(`lang=fr&id=${post.id}`).json()).toEqual({ content: post.content });
  });

  it('un id inconnu ou d’une autre langue : 404', () => {
    const missing = get('lang=en&id=nope');
    expect(missing.status).toBe(404);
    expect(missing.headers.get('cache-control')).toBe('no-store');
    const jpOnly = getPatchPostsFor('jp').find(
      (p) => !getPatchPostsFor('en').some((e) => e.id === p.id),
    );
    if (jpOnly) expect(get(`lang=en&id=${jpOnly.id}`).status).toBe(404);
  });
});
