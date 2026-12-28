/**
 * Contrat du glossaire de l'auto-traduction (R-031) : les noms propres retenus
 * par sevih, avec la traduction du jeu, et seulement elle.
 */
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { gamedata } from '@datagen/lib/paths';
import {
  buildGlossary,
  glossaryTermsIn,
  glossaryMatcher,
  loadGlossary,
  type GlossaryCandidate,
} from './translate-glossary';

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
  fr: 'Tempête d’éclairs',
  es: 'Tormenta eléctrica',
};
const RIN = { en: 'Rin', jp: 'リン', kr: '린', zh: '琳', fr: 'Rin', es: 'Rin' };

const c = (category: GlossaryCandidate['category'], name: GlossaryCandidate['name']) => ({
  category,
  name,
});

describe('buildGlossary', () => {
  it('retient un nom dont les six langues sont sur une même ligne du jeu', () => {
    const g = buildGlossary([c('monster', MAXWELL), c('skill', STORM)], [MAXWELL, STORM]);
    expect(g.entries.zh).toEqual([
      ['Lightning Storm', '闪电风暴'],
      ['Maxwell', '麦克斯威尔'],
    ]);
    expect(g.entries.kr).toContainEqual(['Lightning Storm', '라이트닝 스톰']);
    expect(g.counts).toMatchObject({ monster: 1, skill: 1, character: 0 });
  });

  it('écarte un nom absent des tables du jeu, ou que le jeu ne porte pas sur une même ligne', () => {
    const half = { ...MAXWELL, zh: '麦克斯韦' }; // la traduction de DeepL, pas celle du jeu
    const g = buildGlossary([c('monster', half), c('character', RIN)], [MAXWELL]);
    expect(g.entries.zh).toEqual([]);
    expect(g.dropped.absent).toBe(2);
  });

  it('écarte un nom anglais traduit de deux façons (ambigu), casse ignorée', () => {
    const other = { ...MAXWELL, en: 'MAXWELL', kr: '맥스' };
    const g = buildGlossary([c('monster', MAXWELL), c('monster', other)], [MAXWELL, other]);
    expect(g.entries.kr).toEqual([]);
    expect(g.dropped.ambiguous).toBe(1);
  });

  it('un même nom proposé deux fois à l’identique compte une fois, à la première catégorie', () => {
    const g = buildGlossary([c('character', RIN), c('monster', RIN)], [RIN]);
    expect(g.entries.jp).toEqual([['Rin', 'リン']]);
    expect(g.counts).toMatchObject({ character: 1, monster: 0 });
  });

  it('écarte un skill d’un seul mot, un terme identique partout, un texte balisé', () => {
    const one = {
      en: 'Barrier',
      jp: 'バリア',
      kr: '배리어',
      zh: '屏障',
      fr: 'Barrière',
      es: 'Barrera',
    };
    const same = { en: 'K', jp: 'K', kr: 'K', zh: 'K', fr: 'K', es: 'K' };
    const tagged = { ...STORM, en: '<color=#fff>Storm</color> Two', jp: 'x' };
    const g = buildGlossary(
      [c('skill', one), c('character', same), c('skill', tagged)],
      [one, same, tagged],
    );
    expect(Object.values(g.entries).every((e) => e.length === 0)).toBe(true);
    expect(g.dropped).toMatchObject({ identical: 1, rejected: 1 });
  });

  it('un nom composé entre si chacune de ses parties est sur une ligne du jeu (R-044)', () => {
    const title = {
      en: 'Resonance',
      jp: 'レゾナンス',
      kr: '레조넌스',
      zh: '共鸣',
      fr: 'Résonance',
      es: 'Resonancia',
    };
    const full = {
      en: 'Resonance Rin',
      jp: 'レゾナンス リン',
      kr: '레조넌스 린',
      zh: '共鸣 琳',
      fr: 'Résonance Rin',
      es: 'Resonancia Rin',
    };
    const g = buildGlossary(
      [{ category: 'character', name: full, parts: [title, RIN] }],
      [title, RIN],
    );
    expect(g.entries.kr).toEqual([['Resonance Rin', '레조넌스 린']]);
    const without = buildGlossary(
      [{ category: 'character', name: full, parts: [title, RIN] }],
      [RIN],
    );
    expect(without.entries.kr).toEqual([]);
  });

  it('une langue vide : le nom n’entre pas', () => {
    const g = buildGlossary([c('monster', { ...MAXWELL, es: '' })], [MAXWELL]);
    expect(g.entries.es).toEqual([]);
  });
});

describe('glossaryMatcher et glossaryTermsIn', () => {
  const g = buildGlossary(
    [c('monster', MAXWELL), c('skill', STORM), c('character', RIN)],
    [MAXWELL, STORM, RIN],
  );

  it('repère le nom le plus long, en mot entier et casse respectée', () => {
    const storm = {
      ...STORM,
      en: 'Storm',
      zh: '风暴',
      kr: '스톰',
      jp: 'ストーム',
      fr: 'Tempête',
      es: 'Tormenta',
    };
    const g2 = buildGlossary(
      [c('monster', MAXWELL), c('skill', STORM), c('character', RIN), c('monster', storm)],
      [MAXWELL, STORM, RIN, storm],
    );
    const m = glossaryMatcher(g2, 'zh');
    const found = [...'Maxwell: Lightning Storm, then Storm. Rinse, maxwell.'.matchAll(m!.re)].map(
      (x) => x[0],
    );
    expect(found).toEqual(['Maxwell', 'Lightning Storm', 'Storm']);
    expect(m!.official.get('Lightning Storm')).toBe('闪电风暴');
    expect(glossaryMatcher(g2, 'zh')).toBe(m);
  });

  it('les termes présents en mot entier, avec leurs traductions', () => {
    const found = glossaryTermsIn(
      g,
      ['Maxwell casts Lightning Storm. Rinse and repeat.'],
      ['zh', 'kr'],
    );
    expect(found).toEqual([
      { en: 'Lightning Storm', zh: '闪电风暴', kr: '라이트닝 스톰' },
      { en: 'Maxwell', zh: '麦克斯威尔', kr: '맥스웰' },
    ]);
  });
});
describe('termes de mécanique imposés', () => {
  const g = buildGlossary([c('monster', MAXWELL)], [MAXWELL]);

  it('repéré sans casse et au pluriel, avec la forme du jeu', () => {
    const kr = glossaryMatcher(g, 'kr')!;
    const text = 'Skill Chain, skill chains and SKILL CHAIN; not skill chainsaw.';
    const found = [...text.matchAll(kr.re)].map((x) => x[0]);
    expect(found).toEqual(['Skill Chain', 'skill chains', 'SKILL CHAIN']);
    expect(found.map((f) => kr.lookup(f))).toEqual(['스킬 체인', '스킬 체인', '스킬 체인']);
    expect(glossaryMatcher(g, 'jp')!.lookup('skill chain')).toBe('チェーンスキル');
    expect(glossaryMatcher(g, 'zh')!.lookup('Skill Chains')).toBe('连携技能');
    expect(found.map((f) => glossaryMatcher(g, 'fr')!.lookup(f))).toEqual([
      'chaîne de compétences',
      'chaînes de compétences',
      'chaîne de compétences',
    ]);
  });

  it('le plus long l’emporte ; les mots laissés au traducteur ne sont pas repérés', () => {
    const fr = glossaryMatcher(g, 'fr')!;
    const seen = (text: string) => [...text.matchAll(fr.re)].map((x) => fr.lookup(x[0]));
    expect(seen('her ultimate skill, dual attacks and Chain Finishers')).toEqual([
      'compétence ultime',
      'attaques conjointes',
      'finisseurs de chaîne',
    ]);
    expect(seen('Buff, debuff, enraged, break, a starter, the finisher, a companion')).toEqual([]);
  });

  it('un nom du jeu qui commence par un terme garde sa traduction entière', () => {
    const name = { ...MAXWELL, en: 'Ultimate Maxwell', fr: 'Maxwell suprême' };
    const m = glossaryMatcher(buildGlossary([c('monster', name)], [name]), 'fr')!;
    expect([...'Ultimate Maxwell'.matchAll(m.re)].map((x) => m.lookup(x[0]))).toEqual([
      'Maxwell suprême',
    ]);
  });
});

// Sur les vraies tables, quand l'aire de travail du jeu est là.
const HAS_GAMEDATA = existsSync(gamedata('parsed', 'TextCharacter.json'));

describe.skipIf(!HAS_GAMEDATA)('loadGlossary — tables du jeu', () => {
  it('les noms de R-031 prennent la traduction du jeu', () => {
    const out = loadGlossary();
    if (!('glossary' in out)) throw new Error(out.error);
    const { entries, counts } = out.glossary;
    const zh = new Map(entries.zh);
    const kr = new Map(entries.kr);
    expect(zh.get('Maxwell')).toBe('麦克斯威尔');
    expect(kr.get('Lightning Storm')).toBe('라이트닝 스톰');
    // Hors du contenu retenu : skill d'un seul mot, effet, stat.
    expect(kr.has('Barrier')).toBe(false);
    expect(kr.has('Shocked')).toBe(false);
    expect(kr.has('Speed')).toBe(false);
    // Mot courant : un monstre ou un équipement n'entre pas, un perso si.
    expect(kr.has('Trust')).toBe(false);
    expect(kr.has('King')).toBe(false);
    expect(kr.has('Snow')).toBe(true);
    // R-040 : ni ligne de burst (une description), ni terme de mécanique.
    expect(kr.has('Increases damage')).toBe(false);
    expect(kr.has('Reduces Cooldown')).toBe(false);
    expect(kr.has('Extra Turn')).toBe(false);
    expect(kr.has('Armor Break')).toBe(false);
    expect(kr.has('Chain Passive')).toBe(false);
    expect(
      [...kr.keys()].filter((en) => /^(Adds|Grants|Increases|Reduces|Removes|Inflicts) /.test(en)),
    ).toEqual([]);
    expect(kr.has('Please Die')).toBe(true);
    // R-044 : le nom complet d'un perso à titre, comme le site l'affiche.
    expect(kr.get('Resonance Rin')).toBe('레조넌스 린');
    expect(new Map(entries.fr).get('Demiurge Lambda')).toBe('Démiurge Lambda');
    expect(kr.has('Core Fusion Epsilon')).toBe(true);
    expect(counts.character).toBeGreaterThan(90);
    expect(counts.monster).toBeGreaterThan(250);
    expect(counts.equipment).toBeGreaterThan(200);
    expect(counts.set).toBeGreaterThan(15);
    // Aucune entrée ne peut casser le TSV de DeepL.
    for (const pairs of Object.values(entries))
      for (const [en, tr] of pairs) expect(`${en}${tr}`).not.toMatch(/[\t\n\r]/);
  });
});
