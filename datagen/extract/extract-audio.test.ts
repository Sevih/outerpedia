/** Pistes de l'OST lues du manifeste, et empreinte de leur source. */
import { describe, expect, it } from 'vitest';
import type { BundleInfo } from '../lib/bundle-manifest';
import { planTracks, staleTracks, trackSource, type Track } from './extract-audio';

const bundle = (path: string, filename: string, fileSize = 10): BundleInfo => ({
  name: path.toLowerCase(),
  folder: 'sound',
  filename,
  fileSize,
  assets: [path],
  dependencies: [],
});
const BGM = 'Assets/Editor/Resources/Sound/Bgm';
const INFOS = [
  bundle(`${BGM}/Lobby_01.ogg`, 'loop'),
  bundle(`${BGM}/Lobby_01_intro.ogg`, 'intro'),
  bundle(`${BGM}/Boss_Season_01_intro.ogg`, 'seule'),
  bundle(`${BGM}/Voice_01.ogg`, 'hors-famille'),
  bundle('Assets/Editor/Resources/Texture/Battle_Bg.png', 'image'),
];

describe('planTracks', () => {
  it('fusionne intro et boucle, garde l’intro sans boucle, écarte le reste', () => {
    expect(planTracks(INFOS).map((t) => [t.name, t.parts.map((p) => p.bundle.filename)])).toEqual([
      ['Boss_Season_01_intro', ['seule']],
      ['Lobby_01', ['intro', 'loop']],
    ]);
  });
});

describe('staleTracks', () => {
  it('nomme les pistes sans empreinte ou à l’empreinte ancienne', () => {
    const track = (name: string): Track => ({ ...planTracks(INFOS)[0], name });
    const [a, b, c] = ['a', 'b', 'c'].map(track);
    const done = { 'a.mp3': trackSource(a), 'b.mp3': 'vieille' };
    expect(staleTracks([a, b, c], done)).toEqual(['b', 'c']);
  });
});

describe('trackSource', () => {
  const source = (infos: BundleInfo[], encode?: string[]): string =>
    trackSource(
      planTracks(infos).find((t) => t.name === 'Lobby_01')!,
      encode,
    );
  const withFile = (i: number, filename: string): BundleInfo[] =>
    INFOS.map((b, j) => (j === i ? { ...b, filename } : b));

  it('ne dépend pas de l’ordre du manifeste', () => {
    expect(source([...INFOS].reverse())).toBe(source(INFOS));
  });

  it('change avec la boucle, avec l’intro et avec les réglages d’encodage', () => {
    const all = [
      source(INFOS),
      source(withFile(0, 'loop2')),
      source(withFile(1, 'intro2')),
      source(INFOS, ['-b:a', '256k']),
    ];
    expect(new Set(all).size).toBe(4);
  });

  it('ne bouge pas quand une AUTRE piste change', () => {
    expect(source(withFile(2, 'autre'))).toBe(source(INFOS));
  });
});
