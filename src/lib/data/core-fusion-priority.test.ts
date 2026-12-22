import { describe, expect, it } from 'vitest';
import type { Character } from '@contracts';
import charactersData from '@data/generated/characters.json';
import curatedData from '@data/curated/characters.json';

const CHARS = charactersData as unknown as Record<string, Character>;
const CURATED = curatedData as unknown as Record<string, { skillPriority?: unknown }>;

describe('priorité de skills des Core Fusion', () => {
  // Une Core Fusion monte tous ses skills ensemble, niveau par niveau : un ordre
  // S1/S2/S3 sur sa fiche serait un conseil impossible à suivre.
  it('aucune Core Fusion ne porte de skillPriority', () => {
    const fusions = Object.keys(CHARS).filter((id) => CHARS[id].fusion);
    expect(fusions.length).toBeGreaterThan(0);
    expect(fusions.filter((id) => CURATED[id]?.skillPriority)).toEqual([]);
  });
});
