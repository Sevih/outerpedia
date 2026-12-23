import { describe, expect, it } from 'vitest';
import { nextPushedState, withSources } from './assets-push-state.mjs';

const pushed = { 'images/b.webp': 'b1', 'images/a.webp': 'a1', 'images/retiree.webp': 'r1' };
const current = new Map([
  ['images/a.webp', 'a2'],
  ['images/b.webp', 'b1'],
  ['images/neuve.webp', 'n1'],
]);

describe('nextPushedState', () => {
  it('edge purgé : tout le staging est noté, une clé absente du staging survit', () => {
    expect(nextPushedState(pushed, current, true)).toEqual({
      state: {
        'images/a.webp': 'a2',
        'images/b.webp': 'b1',
        'images/neuve.webp': 'n1',
        'images/retiree.webp': 'r1',
      },
      pending: [],
    });
  });

  it('purge sautée : l’image modifiée reste à repousser, la neuve est notée', () => {
    const { state, pending } = nextPushedState(pushed, current, false);
    expect(pending).toEqual(['images/a.webp']);
    expect(state['images/a.webp']).toBe('a1');
    expect(state['images/neuve.webp']).toBe('n1');
    // Le push suivant, clés Cloudflare en place, la renvoie et la note.
    expect(nextPushedState(state, current, true).state['images/a.webp']).toBe('a2');
  });
});

describe('withSources', () => {
  const served = { 'audio/bgm/A.mp3': 'src:s1', 'images/x.webp': 'x1' };

  it('même source, octets différents : rien n’a changé', () => {
    const { current, unknown } = withSources(
      new Map([
        ['audio/bgm/A.mp3', 'octets-de-l-autre-pc'],
        ['images/x.webp', 'x1'],
      ]),
      served,
      { 'audio/bgm/A.mp3': 's1' },
    );
    expect(Object.fromEntries(current)).toEqual(served);
    expect(unknown).toEqual([]);
  });

  it('source nouvelle : la valeur change, donc le fichier part', () => {
    const { current } = withSources(new Map([['audio/bgm/A.mp3', 'o']]), served, {
      'audio/bgm/A.mp3': 's2',
    });
    expect(current.get('audio/bgm/A.mp3')).toBe('src:s2');
  });

  it('source inconnue du staging : la valeur servie est gardée, et signalée', () => {
    const { current, unknown } = withSources(new Map([['audio/bgm/A.mp3', 'o']]), served, {});
    expect(current.get('audio/bgm/A.mp3')).toBe('src:s1');
    expect(unknown).toEqual(['audio/bgm/A.mp3']);
  });
});
