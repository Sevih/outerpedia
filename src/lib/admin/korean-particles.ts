/**
 * Particule coréenne accordée au mot d'une balise DeepL.
 *
 * Un nom imposé (`translate-glossary.ts`) ou le libellé d'un tag part dans une
 * balise que DeepL ignore : il ne lit pas le mot et accorde la particule collée
 * derrière à un nom qu'il suppose (« 람다은 », « 데카르은 », « 린는 »). La forme
 * d'une particule dépend de la dernière syllabe du mot : avec consonne finale
 * (batchim) 은, 이, 을, 과, 으로, 이나, 이랑, 이며, 이라는, 아 ; sans, 는, 가, 를,
 * 와, 로, 나, 랑, 며, 라는, 야 ; 로 aussi après un ㄹ final (« 카일로 »). Le
 * vocatif 아/야 ne se corrige que vers 야 (R-286).
 *
 * Ici, la particule collée derrière une balise qui porte son mot est choisie au
 * retour, d'après ce mot. Prudence : la particule ne doit être suivie d'aucune
 * syllabe (sauf une suite connue : 과의, 으로는…), sinon c'est un autre mot
 * (« 이다 », « 가능 ») et rien ne change. Un mot qui ne finit pas par une syllabe
 * hangeul (latin, chiffre) est laissé à DeepL.
 */

/** Les paires [après consonne, après voyelle], et les syllabes qui peuvent suivre la particule. */
const PAIRS: Array<{
  cons: string;
  vowel: string;
  next: string;
  rieulVowel?: boolean;
  /** Ne réécrit que vers la forme après voyelle : l'autre sens est ambigu. */
  vowelOnly?: boolean;
}> = [
  { cons: '은', vowel: '는', next: '' },
  { cons: '이', vowel: '가', next: '' },
  { cons: '을', vowel: '를', next: '' },
  { cons: '과', vowel: '와', next: '의는도' },
  // 로부터 : « 린으로부터 », « 람다로부터 ».
  { cons: '으로', vowel: '로', next: '는도서써의만부', rieulVowel: true },
  { cons: '이나', vowel: '나', next: '' },
  { cons: '이랑', vowel: '랑', next: '은도의' },
  // La copule : « 린이며 », « 람다며 ».
  { cons: '이며', vowel: '며', next: '' },
  // La copule citée : « 린이라는 », « 람다라고 ».
  { cons: '이라', vowel: '라', next: '는고' },
  // Le vocatif : « 린아 », « 람다야 ». Dans un seul sens (R-286) : après une
  // consonne, « 린야 » peut être la copule familière (« 린이야 », « c'est Rin »),
  // et « 린아 » (« hé, Rin ») en changerait le sens ; « 람다아 » → « 람다야 » est
  // juste dans les deux lectures.
  { cons: '아', vowel: '야', next: '', vowelOnly: true },
];

/** Chaque forme, la plus longue d'abord (« 이나 » avant « 이 »). */
const FORMS = PAIRS.flatMap((p) => [
  { form: p.cons, pair: p },
  { form: p.vowel, pair: p },
]).sort((a, b) => b.form.length - a.form.length);

const HANGUL_FIRST = 0xac00;
const HANGUL_LAST = 0xd7a3;
const isSyllable = (c: string | undefined) =>
  !!c && c.codePointAt(0)! >= HANGUL_FIRST && c.codePointAt(0)! <= HANGUL_LAST;

/**
 * La finale d'un mot : `'vowel'`, `'rieul'` (ㄹ), `'cons'`, ou `null` quand sa
 * dernière lettre n'est pas une syllabe hangeul. Ponctuation et blancs de fin
 * ignorés (« 린(수영복) » finit par 복).
 */
export function koreanFinal(word: string): 'vowel' | 'rieul' | 'cons' | null {
  const letters = [...word].filter((c) => /[\p{L}\p{N}]/u.test(c));
  const last = letters[letters.length - 1];
  if (!isSyllable(last)) return null;
  const jong = (last.codePointAt(0)! - HANGUL_FIRST) % 28;
  return jong === 0 ? 'vowel' : jong === 8 ? 'rieul' : 'cons';
}

/**
 * La particule qui ouvre `after`, réécrite pour `word` ; `null` si `after`
 * n'ouvre sur aucune particule connue, ou si elle est déjà juste.
 */
export function fixParticle(word: string, after: string): { from: string; to: string } | null {
  const fin = koreanFinal(word);
  if (!fin) return null;
  for (const { form, pair } of FORMS) {
    if (!after.startsWith(form)) continue;
    const next = after.slice(form.length)[0];
    if (isSyllable(next) && !pair.next.includes(next)) return null;
    const want = fin === 'vowel' || (fin === 'rieul' && pair.rieulVowel) ? pair.vowel : pair.cons;
    if (pair.vowelOnly && want !== pair.vowel) return null;
    return want === form ? null : { from: form, to: want };
  }
  return null;
}

/** Une balise de DeepL : vide, ou ouverte, avec son contenu, et refermée. */
const PLACEHOLDER = /<x\s+i=["'](\d+)["']\s*(?:\/>|>([^<]*)<\/x>)/y;

/**
 * Accorde dans un texte rendu par DeepL (XML, balises encore en place) chaque
 * particule collée derrière une balise qui porte son mot. Les balises vides qui
 * ne se lisent pas (`</color>` : `transparent(n)` vrai) sont sautées : « <color>
 * nom</color>은 » s'accorde au nom.
 *
 * Une balise VIDE peut avoir un mot quand même : un tag dont le libellé n'est pas
 * montré à DeepL (un chiffre s'y lirait comme une quantité, R-032 ; texte relancé
 * sans libellés) s'affichera avec ce libellé sur le site. `wordOf(n)` le donne,
 * et la particule s'y accorde ; `''` : rien à accorder.
 */
export function fixKoreanParticles(
  xml: string,
  transparent: (n: number) => boolean,
  wordOf: (n: number) => string = () => '',
): string {
  let out = '';
  let pos = 0;
  while (pos < xml.length) {
    const open = xml.indexOf('<x', pos);
    if (open < 0) break;
    PLACEHOLDER.lastIndex = open;
    const m = PLACEHOLDER.exec(xml);
    if (!m) {
      out += xml.slice(pos, open + 2);
      pos = open + 2;
      continue;
    }
    out += xml.slice(pos, PLACEHOLDER.lastIndex);
    pos = PLACEHOLDER.lastIndex;
    const word = m[2] || wordOf(Number(m[1]));
    if (!word) continue;
    // Les balises transparentes qui suivent le mot passent telles quelles.
    for (;;) {
      PLACEHOLDER.lastIndex = pos;
      const t = PLACEHOLDER.exec(xml);
      if (!t || t[2] || !transparent(Number(t[1]))) break;
      out += t[0];
      pos = PLACEHOLDER.lastIndex;
    }
    const fix = fixParticle(word, xml.slice(pos, pos + 4));
    if (fix) {
      out += fix.to;
      pos += fix.from.length;
    }
  }
  return out + xml.slice(pos);
}
