/**
 * Particule coréenne accordée au mot d'une balise DeepL : « 람다은 » → « 람다는 »,
 * « 데카르은 » → « 데카르는 », « 린는 » → « 린은 » (défauts relevés le 11/12).
 */
import { describe, expect, it } from 'vitest';
import { fixKoreanParticles, fixParticle, koreanFinal } from './korean-particles';

const none = () => false;
const x = (i: number, word: string) => `<x i="${i}">${word}</x>`;

describe('koreanFinal', () => {
  it('voyelle, ㄹ ou autre consonne finale ; rien hors hangeul', () => {
    expect(koreanFinal('람다')).toBe('vowel');
    expect(koreanFinal('카일')).toBe('rieul');
    expect(koreanFinal('린')).toBe('cons');
    expect(koreanFinal('린(수영복)')).toBe('cons');
    expect(koreanFinal('라이트닝 스톰')).toBe('cons');
    expect(koreanFinal('Maxwell')).toBeNull();
    expect(koreanFinal('&amp;')).toBeNull();
    expect(koreanFinal('')).toBeNull();
  });
});

describe('fixParticle', () => {
  it('chaque paire, dans les deux sens', () => {
    expect(fixParticle('람다', '은 ')).toEqual({ from: '은', to: '는' });
    expect(fixParticle('린', '는 ')).toEqual({ from: '는', to: '은' });
    expect(fixParticle('람다', '이 ')).toEqual({ from: '이', to: '가' });
    expect(fixParticle('린', '가.')).toEqual({ from: '가', to: '이' });
    expect(fixParticle('람다', '을')).toEqual({ from: '을', to: '를' });
    expect(fixParticle('린', '를,')).toEqual({ from: '를', to: '을' });
    expect(fixParticle('람다', '과 ')).toEqual({ from: '과', to: '와' });
    expect(fixParticle('린', '와의 ')).toEqual({ from: '와', to: '과' });
    expect(fixParticle('람다', '으로 ')).toEqual({ from: '으로', to: '로' });
    expect(fixParticle('린', '로는 ')).toEqual({ from: '로', to: '으로' });
    expect(fixParticle('카일', '으로 ')).toEqual({ from: '으로', to: '로' });
    expect(fixParticle('람다', '이나 ')).toEqual({ from: '이나', to: '나' });
    expect(fixParticle('린', '랑 ')).toEqual({ from: '랑', to: '이랑' });
  });

  it('les paires du 11/12 au soir : 이며, 이라는/이라고, 로부터, 과는/와도, 아/야', () => {
    expect(fixParticle('람다', '이며 ')).toEqual({ from: '이며', to: '며' });
    expect(fixParticle('린', '며,')).toEqual({ from: '며', to: '이며' });
    expect(fixParticle('람다', '이라는 ')).toEqual({ from: '이라', to: '라' });
    expect(fixParticle('린', '라는 ')).toEqual({ from: '라', to: '이라' });
    expect(fixParticle('린', '라고 ')).toEqual({ from: '라', to: '이라' });
    expect(fixParticle('카일', '라고 ')).toEqual({ from: '라', to: '이라' });
    expect(fixParticle('람다', '이라고 ')).toEqual({ from: '이라', to: '라' });
    expect(fixParticle('린', '로부터 ')).toEqual({ from: '로', to: '으로' });
    expect(fixParticle('람다', '으로부터 ')).toEqual({ from: '으로', to: '로' });
    expect(fixParticle('카일', '으로부터 ')).toEqual({ from: '으로', to: '로' });
    expect(fixParticle('린', '와는 ')).toEqual({ from: '와', to: '과' });
    expect(fixParticle('람다', '과도 ')).toEqual({ from: '과', to: '와' });
    expect(fixParticle('람다', '아,')).toEqual({ from: '아', to: '야' });
  });

  it('아/야 dans un seul sens : « 린야 » peut être la copule (« 린이야 »), on n’en fait pas un vocatif (R-286)', () => {
    expect(fixParticle('린', '야.')).toBeNull();
    expect(fixParticle('린', '야!')).toBeNull();
    expect(fixParticle('카일', '야 ')).toBeNull();
    expect(fixKoreanParticles(`${x(0, '린')}야.`, none)).toBe(`${x(0, '린')}야.`);
    expect(fixKoreanParticles(`${x(0, '람다')}아,`, none)).toBe(`${x(0, '람다')}야,`);
  });

  it('les nouvelles formes, justes ou suivies d’un autre mot, ne bougent pas', () => {
    expect(fixParticle('람다', '며 ')).toBeNull();
    expect(fixParticle('린', '이라는 ')).toBeNull();
    expect(fixParticle('람다', '라고 ')).toBeNull();
    expect(fixParticle('린', '으로부터 ')).toBeNull();
    expect(fixParticle('린', '아 ')).toBeNull();
    // « 이라면 », « 라면 », « 아니 », « 야간 » : pas la particule.
    expect(fixParticle('린', '라면 ')).toBeNull();
    expect(fixParticle('람다', '이라면 ')).toBeNull();
    expect(fixParticle('람다', '아니다')).toBeNull();
    expect(fixParticle('린', '야간 ')).toBeNull();
    expect(fixParticle('린', '로마 ')).toBeNull();
  });

  it('juste, ou suivie d’une autre syllabe (un autre mot), rien ne change', () => {
    expect(fixParticle('람다', '는 ')).toBeNull();
    expect(fixParticle('카일', '로 ')).toBeNull();
    expect(fixParticle('카일', '은 ')).toBeNull();
    expect(fixParticle('람다', '이다.')).toBeNull();
    expect(fixParticle('린', '가능 ')).toBeNull();
    expect(fixParticle('람다', '의 ')).toBeNull();
    expect(fixParticle('Maxwell', '은 ')).toBeNull();
  });
});

describe('fixKoreanParticles', () => {
  it('accorde derrière chaque balise qui porte un mot', () => {
    expect(
      fixKoreanParticles(`${x(0, '람다')}은 ${x(1, '데카르')}을 치고 ${x(2, '린')}는 쉰다.`, none),
    ).toBe(`${x(0, '람다')}는 ${x(1, '데카르')}를 치고 ${x(2, '린')}은 쉰다.`);
  });

  it('une balise vide ne dit rien ; une balise transparente (</color>) est sautée', () => {
    expect(fixKoreanParticles('<x i="0"/>은 남는다', none)).toBe('<x i="0"/>은 남는다');
    const transparent = (n: number) => n === 1;
    expect(fixKoreanParticles(`${x(0, '람다')}<x i="1"/>은`, transparent)).toBe(
      `${x(0, '람다')}<x i="1"/>는`,
    );
    expect(fixKoreanParticles(`${x(0, '람다')}<x i="2"/>은`, transparent)).toBe(
      `${x(0, '람다')}<x i="2"/>은`,
    );
  });

  it('une balise vide dont le tag a un mot (libellé non montré à DeepL) : la particule s’y accorde', () => {
    const wordOf = (n: number) => (n === 0 ? '공격력 30% 증가' : n === 1 ? '감전' : '');
    expect(fixKoreanParticles('<x i="0"/>은 남고, <x i="1"/>를 건다', none, wordOf)).toBe(
      '<x i="0"/>는 남고, <x i="1"/>을 건다',
    );
    // Sans mot (tag mort, couleur) : rien.
    expect(fixKoreanParticles('<x i="2"/>은 남는다', none, wordOf)).toBe('<x i="2"/>은 남는다');
    // Un mot dans la balise l'emporte sur `wordOf`.
    expect(fixKoreanParticles(`${x(1, '람다')}은`, none, wordOf)).toBe(`${x(1, '람다')}는`);
  });

  it('la prose et un texte sans balise restent tels quels', () => {
    expect(fixKoreanParticles('람다은 <x 그대로', none)).toBe('람다은 <x 그대로');
  });
});
