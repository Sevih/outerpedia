/**
 * `PROTECT` de l'auto-traduction (B77) : la CIBLE d'un lien markdown
 * `[libellé](cible)` ne part pas au traducteur et revient intacte ; son
 * libellé, lui, est envoyé à traduire. Vu par ce que `autoTranslate` envoie à
 * DeepL et à Haiku (`fetch` simulé : aucun appel réel).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/admin/guard', () => ({ IS_DEV: true }));

// Le glossaire des noms propres : absent par défaut (les tests de tags ne
// voient que l'appel de traduction), posé par les tests du glossaire.
const glossaryState = vi.hoisted(() => ({
  value: { error: 'pas de glossaire en test' } as unknown,
}));
vi.mock('./translate-glossary', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./translate-glossary')>()),
  loadGlossary: () => glossaryState.value,
}));

const { autoTranslate } = await import('./translate-actions');
const { buildGlossary } = await import('./translate-glossary');
const { forgetDeeplGlossaries } = await import('./deepl-glossary');

const LINE =
  '🔗 [Survey (Global)](https://t.co/KxxijqwJ0f) · see [the {I-I/Free Ether} guide](/guides/x)';

/** Le corps JSON du `n`-ième appel à `fetch`. */
const sent = (fetchMock: ReturnType<typeof vi.fn>, n = 0) =>
  JSON.parse(String((fetchMock.mock.calls[n][1] as RequestInit).body)) as Record<string, unknown>;

beforeEach(() => {
  vi.stubEnv('DEEPL_API_KEY', '');
  vi.stubEnv('DEEPL_API', '');
  vi.stubEnv('ANTHROPIC_API_KEY', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  glossaryState.value = { error: 'pas de glossaire en test' };
  forgetDeeplGlossaries();
});

describe('autoTranslate — la cible d’un lien markdown est protégée', () => {
  it('DeepL : la cible part en balise ignorée, le libellé en prose ; la cible revient intacte', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'test:fx');
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const xml = (JSON.parse(String(init.body)) as { text: string[] }).text[0];
      // Le « traducteur » réécrit la prose et rend les balises telles quelles.
      const text = xml.replace('Survey (Global)', 'Sondage (Global)').replace('see', 'voir');
      return new Response(JSON.stringify({ translations: [{ text }] }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { results, provider } = await autoTranslate([LINE], ['fr']);
    expect(provider).toBe('deepl');

    const xml = (sent(fetchMock).text as string[])[0];
    expect(xml).toBe('🔗 [Survey (Global)<x i="0"/> · see [the <x i="1"/> guide<x i="2"/>');
    expect(xml).not.toContain('t.co');
    expect(xml).not.toContain('/guides/x');

    expect(results[0].fr).toBe(
      '🔗 [Sondage (Global)](https://t.co/KxxijqwJ0f) · voir [the {I-I/Free Ether} guide](/guides/x)',
    );
  });

  it('Haiku : la cible part en marqueur ⟦n⟧, le libellé en prose ; la cible revient intacte', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test');
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as { messages: { content: string }[] };
      const user = body.messages[0].content;
      const payload = JSON.parse(user.slice(user.indexOf('['))) as { id: number; text: string }[];
      const fr = payload[0].text.replace('Survey', 'Sondage');
      return new Response(JSON.stringify({ content: [{ text: JSON.stringify({ 0: { fr } }) }] }), {
        status: 200,
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { results, provider } = await autoTranslate([LINE], ['fr']);
    expect(provider).toBe('haiku');

    const user = (sent(fetchMock).messages as { content: string }[])[0].content;
    expect(user).toContain('[Survey (Global)⟦0⟧ · see [the ⟦1⟧ guide⟦2⟧');
    expect(user).not.toContain('t.co');
    expect(user).not.toContain('/guides/x');

    expect(results[0].fr).toBe(
      '🔗 [Sondage (Global)](https://t.co/KxxijqwJ0f) · see [the {I-I/Free Ether} guide](/guides/x)',
    );
  });
});

/** Le texte que DeepL lit dans un payload : la prose, balises retirées. */
const prose = (xml: string) => xml.replace(/<[^>]*>/g, '');

/** Un DeepL simulé : `rewrite` reçoit le XML envoyé et rend la « traduction ». */
function fakeDeepl(rewrite: (xml: string) => string) {
  vi.stubEnv('DEEPL_API_KEY', 'test:fx');
  const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
    const { text } = JSON.parse(String(init.body)) as { text: string[] };
    return new Response(JSON.stringify({ translations: text.map((t) => ({ text: rewrite(t) })) }), {
      status: 200,
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('autoTranslate — les tags inline ne se lisent pas comme des nombres (R-032)', () => {
  // Les textes de Deckard que DeepL avait abîmés : « {E/Water}e option »,
  // « {E/Water}つ », « {E/Water}가지 », « {D/BT_DOT_LIGHTNING}点伤害 », « n° {C/Healer} ».
  const CASES = [
    '{E/Water} DPS options for the last spot: Resonance Rin has bonus {D/BT_WG_DMG} on her chain attack.',
    'It revives its allies, then inflicts {D/BT_DOT_LIGHTNING} on all enemies while an ally is up.',
    'The best {C/Healer} choice for this fight.',
  ];

  it('DeepL ne reçoit aucun chiffre à la place d’un tag', async () => {
    const fetchMock = fakeDeepl((xml) => xml);
    await autoTranslate(CASES, ['fr']);
    const sentXml = sent(fetchMock).text as string[];
    for (const xml of sentXml) expect(prose(xml), xml).not.toMatch(/\d/);
    expect(sentXml[0]).toBe(
      '<x i="0"/> DPS options for the last spot: Resonance Rin has bonus <x i="1"/> on her chain attack.',
    );
  });

  it('les tags reviennent à leur place, balise vide ou refermée, déplacée par la traduction', async () => {
    fakeDeepl((xml) =>
      xml.startsWith('<x i="0"/> DPS')
        ? 'Options de DPS <x i="0"></x> pour la dernière place : Resonance Rin a un bonus de <x i=\'1\' /> sur son attaque en chaîne.'
        : xml,
    );
    const { results } = await autoTranslate([CASES[0]], ['fr']);
    expect(results[0].fr).toBe(
      'Options de DPS {E/Water} pour la dernière place : Resonance Rin a un bonus de {D/BT_WG_DMG} sur son attaque en chaîne.',
    );
  });
});

describe('autoTranslate — les blancs du bord suivent l’anglais (R-032)', () => {
  it('un « \\n\\n » final ne part pas au moteur et revient tel quel', async () => {
    const fetchMock = fakeDeepl((xml) => xml.replace('Other DPS options.', 'Autres options DPS.'));
    const { results } = await autoTranslate(['Other DPS options.\n\n'], ['fr']);
    expect((sent(fetchMock).text as string[])[0]).toBe('Other DPS options.');
    expect(results[0].fr).toBe('Autres options DPS.\n\n');
  });

  it('des sauts de ligne ajoutés par le moteur au bord sont retirés', async () => {
    fakeDeepl((xml) => `${xml.replace('deals', 'inflige')}\n\n`);
    const { results } = await autoTranslate(['Aisla deals {D/FIXED_DAMAGE} on chain.'], ['kr']);
    expect(results[0].kr).toBe('Aisla inflige {D/FIXED_DAMAGE} on chain.');
  });

  it('un saut de ligne INTÉRIEUR reste au texte traduit', async () => {
    const fetchMock = fakeDeepl((xml) => xml);
    const { results } = await autoTranslate(['First line.\nSecond line.'], ['fr']);
    expect((sent(fetchMock).text as string[])[0]).toBe('First line.\nSecond line.');
    expect(results[0].fr).toBe('First line.\nSecond line.');
  });
});

describe('autoTranslate — glossaire des noms propres du jeu (R-031)', () => {
  const MAXWELL = {
    en: 'Maxwell',
    jp: 'マクスウェル',
    kr: '맥스웰',
    zh: '麦克斯威尔',
    fr: 'Maxwell',
    es: 'Maxwell',
  };
  const glossary = buildGlossary([{ category: 'monster', name: MAXWELL }], [MAXWELL]);

  it('DeepL : le glossaire de chaque langue accompagne sa traduction', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'test:fx');
    glossaryState.value = { glossary };
    const calls: Array<{ url: string; method: string; body: Record<string, unknown> | null }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET';
        const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
        calls.push({ url, method, body });
        if (url.endsWith('/v2/glossaries') && method === 'GET')
          return new Response(JSON.stringify({ glossaries: [] }), { status: 200 });
        if (url.endsWith('/v2/glossaries'))
          return new Response(JSON.stringify({ glossary_id: `g-${String(body?.target_lang)}` }), {
            status: 201,
          });
        const text = (body?.text as string[]).map((t) => ({
          text: t.replace('Maxwell', '麦克斯威尔'),
        }));
        return new Response(JSON.stringify({ translations: text }), { status: 200 });
      }),
    );
    const out = await autoTranslate(['Maxwell revives allies.'], ['zh', 'kr']);
    const translate = calls.filter((c) => c.url.endsWith('/v2/translate'));
    expect(translate.map((c) => [c.body?.target_lang, c.body?.glossary_id])).toEqual([
      ['ZH', 'g-zh'],
      ['KO', 'g-ko'],
    ]);
    expect(out.results[0].zh).toBe('麦克斯威尔 revives allies.');
    expect(out.glossary?.join('\n')).toMatch(/appliqué en zh, kr/);
  });

  it('sans glossaire lisible : la traduction part sans lui, et le dit', async () => {
    vi.stubEnv('DEEPL_API_KEY', 'test:fx');
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const { text } = JSON.parse(String(init.body)) as { text: string[] };
      return new Response(JSON.stringify({ translations: text.map((t) => ({ text: t })) }), {
        status: 200,
      });
    });
    vi.stubGlobal('fetch', fetchMock);
    const out = await autoTranslate(['Maxwell.'], ['fr']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sent(fetchMock)).not.toHaveProperty('glossary_id');
    expect(out.glossary).toEqual(['glossaire du jeu illisible : pas de glossaire en test']);
  });

  it('Haiku : les noms propres du texte, avec leur traduction officielle, sont dans le prompt', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test');
    glossaryState.value = { glossary };
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ content: [{ text: JSON.stringify({ 0: { zh: '麦克斯威尔。' } }) }] }),
          {
            status: 200,
          },
        ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const out = await autoTranslate(['Maxwell.'], ['zh']);
    const system = String(sent(fetchMock).system);
    expect(system).toContain('NOMS PROPRES DU JEU');
    expect(system).toContain('"en":"Maxwell","zh":"麦克斯威尔"');
    expect(out.glossary).toEqual(['glossaire du jeu : 1 nom propre rappelé à Haiku.']);
  });
});
