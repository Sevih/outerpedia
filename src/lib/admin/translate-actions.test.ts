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

// Les libellés des tags (résolus comme le site) : aucun par défaut, la balise
// reste vide ; posés par les tests de R-032 bis.
const labelState = vi.hoisted(() => ({ value: {} as Record<string, Record<string, string>> }));
vi.mock('@/lib/admin/inline-preview', () => ({
  resolveInlineBatch: async (texts: string[], lang: string) =>
    texts.map((t) => {
      const label = labelState.value[lang]?.[t];
      return label ? [{ t: 'effect', label, color: '', isDebuff: true }] : [];
    }),
}));

// Les termes d'élément du jeu : aucun par défaut (balise vide).
const elementState = vi.hoisted(() => ({ value: {} as Record<string, Record<string, string>> }));
vi.mock('@/lib/data/glossaries', () => ({
  getGlossaries: () => ({ elements: elementState.value }),
}));

const { autoTranslate } = await import('./translate-actions');
const { buildGlossary } = await import('./translate-glossary');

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
  labelState.value = {};
  elementState.value = {};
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

describe('autoTranslate — libellés des tags et noms propres du jeu (R-032 bis, R-031)', () => {
  const MAXWELL = {
    en: 'Maxwell',
    jp: 'マクスウェル',
    kr: '맥스웰',
    zh: '麦克斯威尔',
    fr: 'Maxwell',
    es: 'Maxwell',
  };
  const STORM = {
    en: 'Lightning Storm',
    jp: 'ライトニングストーム',
    kr: '라이트닝 스톰',
    zh: '闪电风暴',
    fr: 'Foudre Temps de tempête',
    es: 'Tormenta de Relámpagos',
  };
  const glossary = buildGlossary(
    [
      { category: 'monster', name: MAXWELL },
      { category: 'skill', name: STORM },
    ],
    [MAXWELL, STORM],
  );
  // L'essai du 11/12 : vide, la balise se lisait comme une quantité (kr 개, zh 个).
  const TEXT = 'Maxwell opens with Lightning Storm: it hits {D/BT_DOT_LIGHTNING} targets.';

  it('DeepL lit le libellé du tag et le nom officiel dans la langue cible, sans glossaire DeepL', async () => {
    glossaryState.value = { glossary };
    labelState.value = {
      kr: { '{D/BT_DOT_LIGHTNING}': '감전' },
      zh: { '{D/BT_DOT_LIGHTNING}': '触电' },
    };
    const fetchMock = fakeDeepl((xml) => xml);
    const out = await autoTranslate([TEXT], ['kr', 'zh']);
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toEqual([
      'https://api-free.deepl.com/v2/translate',
      'https://api-free.deepl.com/v2/translate',
    ]);
    expect((sent(fetchMock, 0).text as string[])[0]).toBe(
      '<x i="0">맥스웰</x> opens with <x i="1">라이트닝 스톰</x>: it hits <x i="2">감전</x> targets.',
    );
    expect(sent(fetchMock, 1)).not.toHaveProperty('glossary_id');
    // Le tag revient brut, le nom revient avec la traduction officielle.
    expect(out.results[0].zh).toBe(
      '麦克斯威尔 opens with 闪电风暴: it hits {D/BT_DOT_LIGHTNING} targets.',
    );
    expect(out.glossary).toEqual([
      'noms propres du jeu : 2 imposés avec la traduction officielle.',
    ]);
  });

  it('un terme imposé prend sa majuscule en tête de phrase, pas ailleurs', async () => {
    glossaryState.value = { glossary };
    const fetchMock = fakeDeepl((xml) => xml);
    await autoTranslate(['Extra turn on kill. Dual attacks, extra turns.\nCooldown'], ['fr']);
    const xml = JSON.stringify(sent(fetchMock, 0));
    for (const shown of [
      'Tour supplémentaire',
      'Attaques conjointes',
      'tours supplémentaires',
      'Temps de recharge',
    ])
      // prettier-ignore
      expect(xml).toContain(`>${shown}<`);
  });

  it('fr, es : le mot collé devant un terme féminin s’accorde, élision comprise ; rien d’autre ne bouge', async () => {
    glossaryState.value = { glossary };
    const say = async (lang: 'fr' | 'es', en: string, out: string) => {
      fakeDeepl(() => out);
      return (await autoTranslate([en], [lang])).results[0][lang];
    };
    // prettier-ignore
    for (const [from, to] of [
      ['Son', 'Sa'], ['le', 'la'], ['un', 'une'], ['lors du', 'lors de la'], ['ce', 'cette'],
      ['jusqu’au', 'jusqu’à la'], ['sa', 'sa'], ['leur', 'leur'], ['utilisez-le', 'utilisez-le'],
    ])
      expect(await say('fr', 'x ultimate', `${from} <x i="0">compétence ultime</x>`)).toBe(`${to} compétence ultime`);
    // prettier-ignore
    for (const [from, to] of [
      ['le', 'l’'], ['La', 'L’'], ['de la', 'de l’'], ['du', 'de l’'], ['au', 'à l’'],
      ['sa', 'son '], ['son', 'son '], ['un', 'une '],
    ])
      expect(await say('fr', 'x dual attack', `${from} <x i="0"/>`)).toBe(`${to}attaque conjointe`);
    // prettier-ignore
    for (const [from, to] of [['el', 'la'], ['un', 'una'], ['del', 'de la'], ['Al', 'A la'], ['su', 'su']])
      expect(await say('es', 'x ultimate', `${from} <x i="0"/>`)).toBe(`${to} habilidad definitiva`);
    // Masculin, pluriel, ou un tag : intact.
    expect(await say('fr', 'x cooldown', 'le <x i="0"/>')).toBe('le temps de recharge');
    expect(await say('fr', 'x ultimates', 'les <x i="0"/>')).toBe('les compétences ultimes');
    expect(await say('fr', 'x {B/DUAL_ATTACK}', 'le <x i="0"/>')).toBe('le {B/DUAL_ATTACK}');
  });

  it('un nom déplacé et sa balise refermée reviennent à leur place', async () => {
    glossaryState.value = { glossary };
    fakeDeepl(() => '<x i="1">闪电风暴</x>由<x i="0">麦克斯威尔</x>释放，攻击<x i="2"/>的目标。');
    const out = await autoTranslate([TEXT], ['zh']);
    expect(out.results[0].zh).toBe('闪电风暴由麦克斯威尔释放，攻击{D/BT_DOT_LIGHTNING}的目标。');
  });

  it('fr, es : la marque de pluriel collée derrière une balise est retirée, pas ailleurs', async () => {
    labelState.value = {
      fr: { '{D/BT_WG_DMG}': 'Dégâts Jauge', '{B/DUAL_ATTACK}': 'Double attaque' },
      es: { '{D/BT_WG_DMG}': 'Daño Indicador' },
    };
    fakeDeepl((xml) =>
      xml.includes('chain')
        ? 'Elle inflige des <x i="0">Dégâts Jauge</x>s et peut bénéficier d’<x i="1">Double attaque</x>s, dans les <x i="2"/>es.'
        : 'Aporta <x i="0">Daño Indicador</x>es extra, <x i="1"/> sola.',
    );
    const fr = await autoTranslate(
      ['Deals {D/BT_WG_DMG} and {B/DUAL_ATTACK} on her chain, in {E/Water}.'],
      ['fr'],
    );
    expect(fr.results[0].fr).toBe(
      'Elle inflige des {D/BT_WG_DMG} et peut bénéficier d’{B/DUAL_ATTACK}, dans les {E/Water}.',
    );
    const es = await autoTranslate(['Gives {D/BT_WG_DMG} extra, {E/Water} alone.'], ['es']);
    expect(es.results[0].es).toBe('Aporta {D/BT_WG_DMG} extra, {E/Water} sola.');
  });

  it('derrière un nom imposé, une couleur ou un lien, la lettre collée reste (R-045)', async () => {
    glossaryState.value = { glossary };
    fakeDeepl(
      () => 'Les <x i="0">Maxwell</x>s, un <x i="1"/>buff<x i="2"/>s, le [guide<x i="3"/>s.',
    );
    const out = await autoTranslate(
      ['Maxwell, a <color=#fff>buff</color>, the [guide](/guides/x).'],
      ['fr'],
    );
    expect(out.results[0].fr).toBe(
      'Les Maxwells, un <color=#fff>buff</color>s, le [guide](/guides/x)s.',
    );
  });

  it('kr : la particule collée derrière un nom, une couleur ou un tag s’accorde à son mot', async () => {
    glossaryState.value = { glossary };
    labelState.value = { kr: { '{D/BT_DOT_LIGHTNING}': '감전' } };
    // DeepL ne lit pas la balise : il accorde au nom qu'il suppose.
    fakeDeepl(
      () =>
        '<x i="0">맥스웰</x>는 <x i="1">라이트닝 스톰</x>로 시작하고, <x i="2"/><x i="3">맥스웰</x><x i="4"/>가 <x i="5">감전</x>를 겁니다.',
    );
    const out = await autoTranslate(
      [
        'Maxwell opens with Lightning Storm, <color=#fff>Maxwell</color> applies {D/BT_DOT_LIGHTNING}.',
      ],
      ['kr'],
    );
    expect(out.results[0].kr).toBe(
      '맥스웰은 라이트닝 스톰으로 시작하고, <color=#fff>맥스웰</color>이 {D/BT_DOT_LIGHTNING}을 겁니다.',
    );
  });

  it('kr : derrière un tag dont le libellé a un chiffre (balise vide), la particule s’accorde à ce libellé', async () => {
    labelState.value = { kr: { '{B/BT_STAT|ST_ATK}': '공격력 30% 증가', '{C/X}': '' } };
    const fetchMock = fakeDeepl(() => '<x i="0"/>은 남고 <x i="1"/>를 건다.');
    const out = await autoTranslate(['{B/BT_STAT|ST_ATK} stays, applies {C/X}.'], ['kr']);
    // Le libellé à chiffre ne part pas à DeepL (R-032)…
    expect((sent(fetchMock).text as string[])[0]).toBe('<x i="0"/> stays, applies <x i="1"/>.');
    // … mais la particule s'y accorde ; sans libellé du tout, rien ne bouge.
    expect(out.results[0].kr).toBe('{B/BT_STAT|ST_ATK}는 남고 {C/X}를 건다.');
  });

  it('un mot qui suit la balise après un blanc, ou une langue sans pluriel collé, reste tel quel', async () => {
    fakeDeepl(() => '<x i="0"/> s’applique ; <x i="1"/>sion.');
    const fr = await autoTranslate(['{E/Water} applies; {E/Water}.'], ['fr']);
    expect(fr.results[0].fr).toBe('{E/Water} s’applique ; {E/Water}sion.');
    fakeDeepl(() => '<x i="0"/>s');
    const jp = await autoTranslate(['{E/Water}'], ['jp']);
    expect(jp.results[0].jp).toBe('{E/Water}s');
  });

  it('un élément prend le terme du jeu, pas le libellé court du site (« 수 » se lit « nombre »)', async () => {
    elementState.value = { water: { kr: '수속성', fr: 'Eau' } };
    labelState.value = { kr: { '{E/Water}': '수' } };
    const fetchMock = fakeDeepl((xml) => xml);
    await autoTranslate(['{E/Water} DPS options.'], ['kr']);
    expect((sent(fetchMock).text as string[])[0]).toBe('<x i="0">수속성</x> DPS options.');
  });

  it('une balise perdue : le texte repart une fois sans libellés, et passe s’il revient entier', async () => {
    glossaryState.value = { glossary };
    labelState.value = { kr: { '{D/BT_DOT_LIGHTNING}': '감전' } };
    const fetchMock = fakeDeepl((xml) =>
      xml.includes('감전') ? '<x i="0">맥스웰</x>는 ' : xml.replace('opens with', '시작'),
    );
    const out = await autoTranslate([TEXT], ['kr']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((sent(fetchMock, 1).text as string[])[0]).toBe(
      '<x i="0">맥스웰</x> opens with <x i="1">라이트닝 스톰</x>: it hits <x i="2"/> targets.',
    );
    expect(out.results[0].kr).toBe(
      '맥스웰 시작 라이트닝 스톰: it hits {D/BT_DOT_LIGHTNING} targets.',
    );
    expect(out.glossary).toContain('kr : 1 texte relancé sans libellés (balise perdue).');
  });

  it('une balise de tag perdue deux fois : la traduction est refusée, le tag nommé', async () => {
    fakeDeepl(() => 'Coupé net, ');
    const out = await autoTranslate(['Fatal got access to {D/EXTINCTION}.', 'Plain text.'], ['kr']);
    expect(out.results[0].kr).toBeUndefined();
    expect(out.results[1].kr).toBe('Coupé net,');
    expect(out.glossary).toContain(
      'kr, texte 1 : DeepL a perdu « {D/EXTINCTION} » — traduction refusée.',
    );
  });

  it('un nom perdu par DeepL : la traduction du champ est refusée, et le journal le dit (R-042)', async () => {
    glossaryState.value = { glossary };
    // DeepL rend le texte 1 sans la balise de Lightning Storm, le texte 2 intact.
    fakeDeepl((xml) =>
      xml.includes('opens') ? '<x i="0">麦克斯威尔</x>开场，攻击<x i="2"/>的目标。' : xml,
    );
    const out = await autoTranslate([TEXT, 'Maxwell.'], ['zh']);
    expect(out.results[0].zh).toBeUndefined();
    expect(out.results[1].zh).toBe('麦克斯威尔.');
    expect(out.glossary).toContain(
      'zh, texte 1 : DeepL a perdu « Lightning Storm » — traduction refusée.',
    );
  });

  it('un nom dans un tag ou dans un mot plus long n’est pas touché', async () => {
    glossaryState.value = { glossary };
    const fetchMock = fakeDeepl((xml) => xml);
    await autoTranslate(['{P/Maxwell} and Maxwells, then Maxwell.'], ['kr']);
    expect((sent(fetchMock).text as string[])[0]).toBe(
      '<x i="0"/> and Maxwells, then <x i="1">맥스웰</x>.',
    );
  });

  it('un libellé avec un chiffre laisse la balise vide (il se lirait comme une quantité)', async () => {
    labelState.value = { fr: { '{SK/Rin|S2}': 'Compétence 2' } };
    const fetchMock = fakeDeepl((xml) => xml);
    await autoTranslate(['Use {SK/Rin|S2} first.'], ['fr']);
    expect((sent(fetchMock).text as string[])[0]).toBe('Use <x i="0"/> first.');
  });

  it('sans glossaire lisible : la traduction part sans les noms, et le dit', async () => {
    const fetchMock = fakeDeepl((xml) => xml);
    const out = await autoTranslate(['Maxwell.'], ['fr']);
    expect((sent(fetchMock).text as string[])[0]).toBe('Maxwell.');
    expect(out.glossary).toEqual(['glossaire du jeu illisible : pas de glossaire en test']);
  });

  it('Haiku : un gros lot part en plusieurs envois, rendus dans l’ordre ; une réponse coupée se dit', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'test');
    let stop = 'end_turn';
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as { messages: { content: string }[] };
      const user = body.messages[0].content;
      const list = JSON.parse(user.slice(user.indexOf('['))) as { id: number; text: string }[];
      const out = Object.fromEntries(list.map((x) => [x.id, { fr: `fr ${x.text.slice(0, 2)}` }]));
      return new Response(
        JSON.stringify({ content: [{ text: JSON.stringify(out) }], stop_reason: stop }),
        { status: 200 },
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    const texts = ['t0', 't1', 't2', 't3'].map((t) => t.padEnd(4000, 'x'));
    const { results } = await autoTranslate(texts, ['fr']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(results.map((r) => r.fr)).toEqual(['fr t0', 'fr t1', 'fr t2', 'fr t3']);
    stop = 'max_tokens';
    await expect(autoTranslate(['court'], ['fr'])).rejects.toThrow('trop long');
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
