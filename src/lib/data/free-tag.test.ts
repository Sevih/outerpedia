/**
 * Le tag `free` et l'onglet « Free Heroes » du guide disent la même chose : un
 * héros offert cité par le guide porte le tag, et réciproquement.
 */
import { describe, expect, it } from 'vitest';
import type { CharacterCurated } from '@contracts';
import { freeHeroesSources } from '@/app/[lang]/guides/_contents/general-guides/free-heroes-start-banner/recommended';
import curatedData from '../../../data/curated/characters.json';
import { findCharacterByName } from './characters';

const curated = curatedData as unknown as Record<string, CharacterCurated>;

/**
 * Tagués `free` sans être dans le guide, gardés par sevih (22/12) : trois 2★, et
 * deux Core Fusion dont le héros de base est gratuit.
 */
const TAG_ONLY = ['K', 'Eva', 'Lisha', 'Core Fusion Lisha', 'Core Fusion Veronica'].map(
  (name) => findCharacterByName(name)?.id ?? `inconnu : ${name}`,
);

const tagged = Object.keys(curated).filter((id) => curated[id].tags?.includes('free'));
const inGuide = new Set(
  freeHeroesSources.flatMap((s) =>
    s.entries.flatMap((e) => e.names.map((n) => findCharacterByName(n)?.id ?? `inconnu : ${n}`)),
  ),
);

describe('tag `free` et guide des héros gratuits', () => {
  it('chaque héros du guide porte le tag', () => {
    expect([...inGuide].filter((id) => !tagged.includes(id))).toEqual([]);
  });

  it('chaque tag est dans le guide, sauf les exceptions nommées', () => {
    const missing = tagged.filter((id) => !inGuide.has(id));
    expect(missing.sort()).toEqual([...TAG_ONLY].sort());
  });
});
