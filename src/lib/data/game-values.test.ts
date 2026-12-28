import { describe, expect, it } from 'vitest';
import { GAME_VALUES, gameValueText } from './game-values';

describe('GAME_VALUES — chaque clé se lit dans sa table', () => {
  /** Sources facultatives : absentes d'un patch sans les rendre fausses (R-086, R-098). */
  const OPTIONAL = new Set(['ether-daily-mission-event']);

  it.each(Object.keys(GAME_VALUES).filter((k) => !OPTIONAL.has(k)))('%s', (key) => {
    const v = GAME_VALUES[key].get();
    expect(typeof v).toBe('number');
    expect(Number.isFinite(v)).toBe(true);
  });

  it.each([...OPTIONAL])('%s : nombre positif ou undefined (source facultative)', (key) => {
    const v = GAME_VALUES[key].get();
    if (v !== undefined) {
      expect(Number.isFinite(v)).toBe(true);
      expect(v).toBeGreaterThan(0);
    }
  });

  it('valeurs citées par les guides au 12/12 (un rouge après un patch = le jeu a changé)', () => {
    expect(GAME_VALUES['transcend-3star-unlock-pieces'].get()).toBe(250);
    expect(GAME_VALUES['transcend-3star-steps-pieces'].get()).toBe(900);
    expect(GAME_VALUES['limit-break-from-level'].get()).toBe(100);
    expect(GAME_VALUES['transcend-3star-step-pieces'].get()).toBe(150);
    expect(GAME_VALUES['transcend-max-star'].get()).toBe(6);
    expect(GAME_VALUES['affinity-max-level'].get()).toBe(100);
    expect(GAME_VALUES['ee-affinity-level'].get()).toBe(10);
    expect(GAME_VALUES['affinity-points-ee-unlock'].get()).toBe(170000);
    expect(GAME_VALUES['transcend-3star-dupe-pieces'].get()).toBe(150);
  });

  it('équipement', () => {
    expect(GAME_VALUES['gear-max-enhance'].get()).toBe(10);
    expect(GAME_VALUES['gear-singularity-max-enhance'].get()).toBe(15);
    expect(GAME_VALUES['gear-singularity-steps'].get()).toBe(5);
    expect(GAME_VALUES['gear-singularity-first-level'].get()).toBe(11);
    expect(GAME_VALUES['gear-singularity-last-step-from'].get()).toBe(14);
    expect(GAME_VALUES['gear-max-tier'].get()).toBe(4);
    expect(GAME_VALUES['gear-tier-main-stat-percent'].get()).toBe(5);
  });

  it('constantes du jeu (game-config.json)', () => {
    expect(GAME_VALUES['character-max-level'].get()).toBe(120);
    expect(GAME_VALUES['exploration-stamina'].get()).toBe(30);
    expect(GAME_VALUES['antiparticle-base-cap-hours'].get()).toBe(12);
    expect(GAME_VALUES['chaos-gear-max-durability'].get()).toBe(6);
  });

  it('revenus d’Ether (ether-income.json)', () => {
    expect(GAME_VALUES['ether-daily-missions'].get()).toBe(50);
    expect(GAME_VALUES['ether-daily-free-pack'].get()).toBe(15);
    expect(GAME_VALUES['ether-daily-antiparticle-base'].get()).toBe(72);
    expect(GAME_VALUES['ether-daily-antiparticle-max'].get()).toBe(120);
    expect(GAME_VALUES['ether-weekly-free-pack'].get()).toBe(75);
    expect(GAME_VALUES['ether-weekly-missions'].get()).toBe(150);
    expect(GAME_VALUES['ether-weekly-guild-checkin'].get()).toBe(150);
    expect(GAME_VALUES['ether-daily-arena'].get()).toBe(20);
    expect(GAME_VALUES['ether-daily-my-room'].get()).toBe(10);
    expect(GAME_VALUES['ether-monthly-survey-hub'].get()).toBe(500);
    expect(GAME_VALUES['ether-weekly-singularity-missions'].get()).toBe(250);
    expect(GAME_VALUES['ether-monthly-joint-mission'].get()).toBe(880);
    expect(GAME_VALUES['ether-monthly-free-pack'].get()).toBe(150);
    expect(GAME_VALUES['ether-monthly-checkin'].get()).toBe(800);
  });

  it('coûts en Stamina (stamina-costs.json)', () => {
    expect(GAME_VALUES['special-request-ecology-study-stage-12-stamina-3-runs'].get()).toBe(36);
    expect(GAME_VALUES['special-request-stage-13-stamina'].get()).toBe(16);
    expect(GAME_VALUES['irregular-pursuit-very-hard-finder-attempt-1'].get()).toBe(0);
    expect(GAME_VALUES['irregular-pursuit-very-hard-finder-attempt-2'].get()).toBe(14);
    expect(GAME_VALUES['irregular-pursuit-very-hard-finder-attempt-3'].get()).toBe(20);
    expect(GAME_VALUES['irregular-pursuit-very-hard-joiner-attempt-1'].get()).toBe(20);
    expect(GAME_VALUES['irregular-pursuit-very-hard-joiner-attempt-2'].get()).toBe(14);
    expect(GAME_VALUES['irregular-pursuit-very-hard-joiner-attempt-3'].get()).toBe(10);
    expect(GAME_VALUES['story-hard-sweep-bosses'].get()).toBe(6);
    expect(GAME_VALUES['story-hard-sweep-entries'].get()).toBe(5);
    expect(GAME_VALUES['story-hard-sweep-stamina'].get()).toBe(10);
    expect(GAME_VALUES['story-hard-sweep-daily-stamina'].get()).toBe(300);
    expect(GAME_VALUES['special-request-stage-13-daily-stamina'].get()).toBe(480);
    expect(GAME_VALUES['daily-stamina-baseline'].get()).toBe(810);
    expect(GAME_VALUES['daily-stamina-baseline-with-ecology'].get()).toBe(1290);
  });

  it('sets d’armure (equipment/sets.json)', () => {
    expect(GAME_VALUES['speed-set-2p-upgraded-percent'].get()).toBe(13);
    expect(GAME_VALUES['speed-set-4p-percent'].get()).toBe(25);
  });

  it('recrutement (recruit.json)', () => {
    expect(GAME_VALUES['recruit-pity-every'].get()).toBe(100);
    expect(GAME_VALUES['recruit-pickup-pity-max'].get()).toBe(2);
    expect(GAME_VALUES['recruit-limited-pity-max'].get()).toBe(2);
  });

  it('sous-stats (enhance.json, subOptionLevels)', () => {
    expect(GAME_VALUES['gear-substat-yellow-cap-best'].get()).toBe(4);
    expect(GAME_VALUES['gear-substat-yellow-cap'].get()).toBe(3);
  });
});

describe('gameValueText', () => {
  it('formate selon la langue (séparateurs alignés sur les guides, R-091)', () => {
    expect(gameValueText('transcend-3star-steps-pieces', 'en')).toBe('900');
    expect(gameValueText(' character-max-level ', 'jp')).toBe('120');
    const points = 'affinity-points-ee-unlock';
    expect(gameValueText(points, 'en')).toBe('170,000');
    expect(gameValueText(points, 'fr')).toBe('170\u00a0000'); // espace insécable
    expect(gameValueText(points, 'es')).toBe('170,000');
    expect(gameValueText(points, 'jp')).toBe('170,000');
    expect(gameValueText(points, 'kr')).toBe('170,000');
    expect(gameValueText(points, 'zh')).toBe('170,000');
  });

  it('pourcentage collé au nombre dans toutes les langues', () => {
    for (const lang of ['en', 'fr', 'es', 'jp', 'kr', 'zh'] as const) {
      expect(gameValueText('gear-tier-main-stat-percent', lang)).toBe('5%');
    }
  });

  it('clé inconnue : undefined', () => {
    expect(gameValueText('nope', 'en')).toBeUndefined();
  });
});
