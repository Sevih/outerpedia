/**
 * Un nom de boss dans un titre de guide est celui du JEU, dans chaque langue. Le
 * titre s'écrit à la main : « Harshna » et « Venion » portaient en zh des noms
 * qui n'existent nulle part dans le jeu, « Frost Legion » en jp, kr et zh aussi.
 *
 * Noms acceptés : le boss du guide (`meta.bossId`), les combats où il figure, et
 * les raids de guilde du jeu. Le titre peut être plus long (« Guide … ») ou
 * plus court (« Harshna » pour « Revenant Dragon Harshna »).
 */
import { describe, expect, it } from 'vitest';
import type { LocalizedText } from '@contracts';
import encountersData from '../../../data/generated/encounters.json';
import glossariesData from '../../../data/generated/glossaries.json';
import { LANGS } from '@/lib/i18n/config';
import { listGuides } from './guides';
import { getMonster } from './monsters';

/** Catégories dont le titre nomme un boss (`adventure` nomme un épisode). */
const CATEGORIES = new Set([
  'adventure-license',
  'dimensional-singularity',
  'guild-raid',
  'irregular-extermination',
  'special-request',
  'world-boss',
]);

/** Écarts regardés et gardés : `categorie/slug langue` → pourquoi. */
const KNOWN: Record<string, string> = {
  'adventure-license/anubis-al fr': 'le jeu dit « Gardien d’Anubis », le guide garde l’anglais',
  'adventure-license/anubis-al es': 'le jeu abrège « Guardián Anubis »',
  'adventure-license/chimera-al es': 'le jeu abrège « Quimera No Ident. »',
  'special-request/chimera es': 'le jeu abrège « Quimera No Ident. »',
  'adventure-license/fulmination-al fr': 'le guide garde le nom anglais',
  'adventure-license/fulmination-al es': 'le jeu abrège « Traje Asalto »',
  'guild-raid/prevent-world-alteration fr': 'le jeu abrège « Prév. l’altération de monde »',
};

const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/^the /, '')
    .replace(/[\s・·,:：\-’']/g, '');

const encounters = Object.values(
  encountersData as unknown as Record<string, { name?: LocalizedText; monsters: { id: string }[] }>,
);
const raids = Object.values(
  (glossariesData as unknown as { guildRaidSeasons: Record<string, LocalizedText> })
    .guildRaidSeasons,
);

const guides = listGuides().filter((g) => CATEGORIES.has(g.category) && g.bossId);

const mismatches = guides.flatMap((g) => {
  const names: (LocalizedText | undefined)[] = [
    getMonster(g.bossId!)?.name,
    ...encounters.filter((e) => e.monsters.some((m) => m.id === g.bossId)).map((e) => e.name),
    ...(g.category === 'guild-raid' ? raids : []),
  ];
  return LANGS.filter((lang) => {
    const title = norm(g.title[lang] ?? '');
    return !names.some((n) => {
      const name = norm(n?.[lang] ?? '');
      return name !== '' && title !== '' && (title.includes(name) || name.includes(title));
    });
  }).map((lang) => `${g.category}/${g.slug} ${lang}`);
});

describe('noms de boss dans les titres de guides', () => {
  it('le scan trouve des guides à boss', () => {
    expect(guides.length).toBeGreaterThan(30);
  });

  it('chaque titre porte un nom du jeu, hors exceptions nommées', () => {
    expect(mismatches.filter((id) => !(id in KNOWN))).toEqual([]);
  });

  it('chaque exception sert encore (sinon : la retirer)', () => {
    expect(Object.keys(KNOWN).filter((id) => !mismatches.includes(id))).toEqual([]);
  });
});
