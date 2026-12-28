import { afterEach, describe, expect, it, vi } from 'vitest';
import setsData from '../../data/generated/equipment/sets.json';
import { GAME_LANGS, emptyDict, type LangDict } from './lang';
import { setName, setShortName } from './set-names';

const dict = (d: Partial<LangDict>): LangDict => ({ ...emptyDict(), ...d });

afterEach(() => vi.restoreAllMocks());

describe('setName', () => {
  it('remplace un nom inutilisable, garde les autres langues et les autres sets', () => {
    expect(setName('12', dict({ en: 'Critical Strike Set', fr: '' }))).toEqual(
      dict({ en: 'Critical Strike Set', fr: 'Frappe critique' }),
    );
    expect(setName('4', dict({ fr: 'Critique touché Ensemble' })).fr).toBe('Coup critique');
    const speed = dict({ fr: 'vitesse Ensemble' });
    expect(setName('13', speed)).toEqual(speed);
  });

  it('un nom corrigé par le jeu reprend la main, et le build le dit', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(setName('12', dict({ fr: 'Ensemble de frappe' })).fr).toBe('Ensemble de frappe');
    expect(warn).toHaveBeenCalledOnce();
  });
});

describe('setShortName', () => {
  it('retire le mot « set » en tête ou en fin, dans chaque langue', () => {
    expect(
      setShortName({
        en: 'Fortification set',
        jp: '速度セット',
        kr: '속도 세트',
        zh: '速度套装',
        fr: "Ensemble d'atténuation",
        es: 'Conjunto de Inmunidad',
      }),
    ).toEqual({
      en: 'Fortification',
      jp: '速度',
      kr: '속도',
      zh: '速度',
      fr: 'Atténuation',
      es: 'Inmunidad',
    });
    expect(setShortName(dict({ fr: 'vitesse Ensemble', es: 'VEL Set' }))).toEqual(
      dict({ fr: 'Vitesse', es: 'VEL' }),
    );
  });

  it('sets servis : court rempli, distinct et sans le mot « set » dans chaque langue', () => {
    const names = Object.values(setsData as unknown as Record<string, { name: LangDict }>);
    for (const lang of GAME_LANGS) {
      const shorts = names.map((s) => setShortName(s.name)[lang]);
      expect(shorts.filter((s) => !s || /\b(set|ensemble|conjunto)\b|セット|세트|套装/i.test(s))).toEqual([]); // prettier-ignore
      expect(new Set(shorts).size).toBe(shorts.length);
    }
  });
});
