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
  });
});

describe('gameValueText', () => {
  it('formate selon la langue', () => {
    expect(gameValueText('transcend-3star-steps-pieces', 'en')).toBe('900');
    expect(gameValueText(' limit-break-max-level ', 'jp')).toBe('120');
  });

  it('clé inconnue : undefined', () => {
    expect(gameValueText('nope', 'en')).toBeUndefined();
  });
});
