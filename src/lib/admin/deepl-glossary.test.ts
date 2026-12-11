/**
 * Les glossaires DeepL de l'auto-traduction (R-031) : créés, réutilisés,
 * remplacés — et jamais un glossaire du compte qui n'est pas à nous.
 * `fetch` simulé : aucun appel réel.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetDeeplGlossaries, glossaryName, syncDeeplGlossaries } from './deepl-glossary';
import { buildGlossary } from './translate-glossary';

const MAXWELL = {
  en: 'Maxwell',
  jp: 'マクスウェル',
  kr: '맥스웰',
  zh: '麦克斯威尔',
  fr: 'Maxwell',
  es: 'Maxwell',
};
const G = buildGlossary([{ category: 'monster', name: MAXWELL }], [MAXWELL]);
const HOST = 'https://api-free.deepl.com';

interface Call {
  method: string;
  url: string;
  body?: Record<string, unknown>;
}

/** Un compte DeepL simulé : sa liste de glossaires, et ce qu'on lui demande. */
function account(existing: Array<{ glossary_id: string; name: string }>, fail: string[] = []) {
  const calls: Call[] = [];
  let n = 0;
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body = init?.body
      ? (JSON.parse(String(init.body)) as Record<string, unknown>)
      : undefined;
    calls.push({ method, url, body });
    if (method === 'GET')
      return new Response(JSON.stringify({ glossaries: existing }), { status: 200 });
    if (method === 'POST') {
      if (fail.includes(String(body?.target_lang)))
        return new Response('unsupported', { status: 400 });
      return new Response(JSON.stringify({ glossary_id: `new-${++n}`, name: body?.name }), {
        status: 201,
      });
    }
    return new Response(null, { status: 204 });
  });
  return { calls, fetchMock: fetchMock as unknown as typeof fetch };
}

beforeEach(() => forgetDeeplGlossaries());

describe('syncDeeplGlossaries', () => {
  it('crée un glossaire par langue, au TSV des noms du jeu', async () => {
    const { calls, fetchMock } = account([]);
    const out = await syncDeeplGlossaries(HOST, 'k:fx', G, fetchMock);
    const posts = calls.filter((c) => c.method === 'POST');
    expect(posts.map((c) => c.body?.target_lang)).toEqual(['ja', 'ko', 'zh', 'fr', 'es']);
    expect(posts[2].body).toMatchObject({
      name: glossaryName('zh', G.hash),
      source_lang: 'en',
      entries: 'Maxwell\t麦克斯威尔',
      entries_format: 'tsv',
    });
    expect(Object.keys(out.ids)).toEqual(['jp', 'kr', 'zh', 'fr', 'es']);
  });

  it('réutilise ceux de la même empreinte, sans rien créer', async () => {
    const existing = (['jp', 'kr', 'zh', 'fr', 'es'] as const).map((l, i) => ({
      glossary_id: `old-${i}`,
      name: glossaryName(l, G.hash),
    }));
    const { calls, fetchMock } = account(existing);
    const out = await syncDeeplGlossaries(HOST, 'k:fx', G, fetchMock);
    expect(calls.map((c) => c.method)).toEqual(['GET']);
    expect(out.ids.zh).toBe('old-2');
  });

  it('remplace les nôtres d’une empreinte périmée, et ne touche jamais un autre glossaire du compte', async () => {
    const { calls, fetchMock } = account([
      { glossary_id: 'stale-zh', name: glossaryName('zh', 'aaaaaaaaaaaa') },
      { glossary_id: 'foreign', name: 'mon glossaire perso en-zh' },
      { glossary_id: 'foreign-2', name: 'outerpedia-quickX en-zh 123' },
    ]);
    await syncDeeplGlossaries(HOST, 'k:fx', G, fetchMock);
    const deleted = calls.filter((c) => c.method === 'DELETE').map((c) => c.url);
    expect(deleted).toEqual([`${HOST}/v2/glossaries/stale-zh`]);
  });

  it('une paire refusée par DeepL part sans glossaire, et la suivante retente', async () => {
    const first = account([], ['ko']);
    const out = await syncDeeplGlossaries(HOST, 'k:fx', G, first.fetchMock);
    expect(out.ids.kr).toBeUndefined();
    expect(out.ids.zh).toBeDefined();
    expect(out.log.join('\n')).toMatch(/glossaire kr non créé : HTTP 400/);

    const second = account([]);
    await syncDeeplGlossaries(HOST, 'k:fx', G, second.fetchMock);
    expect(second.calls.length).toBeGreaterThan(0);
  });

  it('une synchronisation réussie n’est pas refaite dans le process', async () => {
    const first = account([]);
    await syncDeeplGlossaries(HOST, 'k:fx', G, first.fetchMock);
    const second = account([]);
    await syncDeeplGlossaries(HOST, 'k:fx', G, second.fetchMock);
    expect(second.calls).toEqual([]);
  });

  it('liste illisible : aucun glossaire, la raison au journal', async () => {
    const fetchMock = vi.fn(async () => new Response('forbidden', { status: 403 }));
    const out = await syncDeeplGlossaries(HOST, 'k:fx', G, fetchMock as unknown as typeof fetch);
    expect(out.ids).toEqual({});
    expect(out.log[0]).toMatch(/glossaires DeepL illisibles : HTTP 403/);
  });
});
