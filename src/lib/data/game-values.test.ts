import { describe, expect, it } from 'vitest';
import { GAME_VALUES, gameValueText } from './game-values';

describe('GAME_VALUES — chaque clé se lit dans sa table', () => {
  it.each(Object.keys(GAME_VALUES))('%s', (key) => {
    const v = GAME_VALUES[key].get();
    expect(typeof v).toBe('number');
    expect(Number.isFinite(v)).toBe(true);
  });

  it('valeurs citées par les guides au 12/12 (un rouge après un patch = le jeu a changé)', () => {
    expect(GAME_VALUES['transcend-3star-unlock-pieces'].get()).toBe(250);
    expect(GAME_VALUES['transcend-3star-steps-pieces'].get()).toBe(900);
    expect(GAME_VALUES['limit-break-from-level'].get()).toBe(100);
    expect(GAME_VALUES['limit-break-max-level'].get()).toBe(120);
    expect(GAME_VALUES['transcend-3star-step-pieces'].get()).toBe(150);
    expect(GAME_VALUES['transcend-max-star'].get()).toBe(6);
    expect(GAME_VALUES['affinity-max-level'].get()).toBe(100);
    expect(GAME_VALUES['affinity-points-level-10'].get()).toBe(170000);
  });

  it('équipement', () => {
    expect(GAME_VALUES['gear-max-enhance'].get()).toBe(10);
    expect(GAME_VALUES['gear-singularity-max-enhance'].get()).toBe(15);
    expect(GAME_VALUES['gear-singularity-steps'].get()).toBe(5);
    expect(GAME_VALUES['gear-max-tier'].get()).toBe(4);
    expect(GAME_VALUES['gear-tier-main-stat-percent'].get()).toBe(5);
  });
});

describe('gameValueText', () => {
  it('formate selon la langue', () => {
    expect(gameValueText('transcend-3star-steps-pieces', 'en')).toBe('900');
    expect(gameValueText(' limit-break-max-level ', 'jp')).toBe('120');
    expect(gameValueText('affinity-points-level-10', 'en')).toBe('170,000');
    expect(gameValueText('affinity-points-level-10', 'fr')).toBe('170\u202f000');
  });

  it('pourcentage : espace de la langue', () => {
    expect(gameValueText('gear-tier-main-stat-percent', 'en')).toBe('5%');
    expect(gameValueText('gear-tier-main-stat-percent', 'fr')).toBe('5\u202f%');
  });

  it('clé inconnue : undefined', () => {
    expect(gameValueText('nope', 'en')).toBeUndefined();
  });
});
