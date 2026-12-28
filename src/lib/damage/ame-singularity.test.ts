/**
 * Ame mesurée en jeu coup par coup (vidéos de Sevih, 28/12/2026, Dimensional
 * Singularity, Harshna) : S1 sous Ume Ichirin, S3 sous Sakura, Chiru et sous
 * Ume Ichirin. À part des fixtures : le boss change de rang PENDANT l'attaque,
 * ce qu'une ligne du rapport, calculée à un seul rang, ne rend pas.
 *
 * Ce que les mesures établissent :
 *  - Sakura, Chiru = `BT_2000065_A` = variante `second` : S3 à 1 000 ‰ ;
 *  - Ume Ichirin = `BT_2000065_B` = variante `third` : S1 à 500 ‰ puis
 *    1 000 ‰, S3 à 1 200 ‰ ;
 *  - une cascade par clip : chacune fixe son total à son premier coup, le
 *    dernier coup comble ;
 *  - la DEF du boss suit son rang à chaque coup ; ses options de rang et l'ATK
 *    que lit Thumping Odyssey restent celles du lancer.
 */
import { describe, expect, it } from 'vitest';
import ameS1 from './fixtures/ame-harshna-e-s1.json';
import { playAcrossRanks, type SingularityAttack } from './fixtures/singularity-replay';

/**
 * Le S1 enchaîne un second clip (`2000065_Skill_2_*`), sa propre cascade. Le
 * rapport verse l'arrondi à son event à facteur 0, qui ne frappe pas en jeu :
 * il revient au dernier coup.
 */
const ameClips: SingularityAttack['clips'] = (hits) => {
  const clips: number[][] = [[]];
  for (const h of hits) {
    if (h.id.startsWith('2000065_Skill_2_') && clips.length === 1) clips.push([]);
    const clip = clips.at(-1)!;
    if (h.id === '2000065_Skill_2_2_5') clip[clip.length - 1] += h.damage;
    else clip.push(h.damage);
  }
  return clips;
};

const play = (attack: Omit<SingularityAttack, 'fixture' | 'clips'>): number[] =>
  playAcrossRanks({ ...attack, fixture: ameS1, clips: ameClips });

const sum = (hits: number[]): number => hits.reduce((a, b) => a + b, 0);

describe('Ame contre Harshna, mesurée coup par coup', () => {
  it('S1 sous Ume Ichirin, après un S1 et un S3 passé : 17 coups', () => {
    const played = play({ slot: 'S1', variant: 'third', dealtBefore: 46_295 + 231_778 });
    expect(played).toEqual([
      ...[8881, 6661, 4440, 4440, 4396, 6595, 8994],
      ...[24094, 26380, 26122, 1567, 1552, 1552, 1552, 1552, 1552, 2013],
    ]);
    expect(sum(played)).toBe(132_343);
  });

  it('S3 sous Sakura, Chiru, au tour 0 : 8 coups', () => {
    const played = play({ slot: 'S3', variant: 'second', dealtBefore: 0 });
    expect(played).toEqual([23177, 23177, 23177, 23177, 23177, 22989, 22989, 69915]);
    expect(sum(played)).toBe(231_778);
  });

  it('S3 sous Ume Ichirin, après un S1, animation regardée : 8 coups', () => {
    const played = play({ slot: 'S3', variant: 'third', dealtBefore: 46_295 });
    expect(played).toEqual([23177, 23177, 23177, 22989, 22989, 22808, 22808, 117009]);
    expect(sum(played)).toBe(278_134);
  });
});
