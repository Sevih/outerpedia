import { describe, expect, it, vi } from 'vitest';
import type { UnlockEntry } from '@contracts';
import unlockData from '@data/generated/unlock-content.json';
import { getUnlockEntry, unlockConditionText } from '@/lib/data/unlock-content';

const ENTRIES = (unlockData as { entries: UnlockEntry[] }).entries;

describe('getUnlockEntry — la PREMIÈRE ligne d’un ContentType gagne, comme le jeu', () => {
  it('sur la donnée réelle : l’entrée rendue est la première de `entries` pour son type', () => {
    for (const type of new Set(ENTRIES.map((e) => e.contentType))) {
      expect(getUnlockEntry(type), type).toBe(ENTRIES.find((e) => e.contentType === type));
    }
  });

  it('sur une fixture à doublon : la première, pas la dernière', async () => {
    const first: UnlockEntry = { contentType: 'DUP', requirements: [{ stage: 'A' }] };
    const last: UnlockEntry = { contentType: 'DUP', requirements: [{ stage: 'B' }] };
    vi.resetModules();
    vi.doMock('@data/generated/unlock-content.json', () => ({
      default: { entries: [first, last] },
    }));
    const fresh = await import('@/lib/data/unlock-content');
    expect(fresh.getUnlockEntry('DUP')).toBe(first);
    vi.doUnmock('@data/generated/unlock-content.json');
  });
});

describe('unlockConditionText — la condition en texte, pour le tag {U/…}', () => {
  // Attendus calculés sur la donnée : le stage change avec les patchs (CHAOS_RIFT
  // passe de S1H-10-5 à S1H-1-5 au 804), la forme du texte non.
  const chaos = getUnlockEntry('CHAOS_RIFT')!.requirements[0];

  it('CHAOS_RIFT : le code du stage puis son titre, guillemets de chaque langue', () => {
    expect(unlockConditionText('CHAOS_RIFT', 'en')).toBe(
      `${chaos.stage} "${chaos.dungeonName!.en}"`,
    );
    expect(unlockConditionText('CHAOS_RIFT', 'fr')).toBe(
      `${chaos.stage} « ${chaos.dungeonName!.fr} »`,
    );
    expect(unlockConditionText('CHAOS_RIFT', 'es')).toBe(
      `${chaos.stage} «${chaos.dungeonName!.es}»`,
    );
    expect(unlockConditionText('CHAOS_RIFT', 'jp')).toBe(
      `${chaos.stage}「${chaos.dungeonName!.jp}」`,
    );
    expect(unlockConditionText('CHAOS_RIFT', 'kr')).toBe(
      `${chaos.stage} 「${chaos.dungeonName!.kr}」`,
    );
    expect(unlockConditionText('CHAOS_RIFT', 'zh')).toBe(
      `${chaos.stage}「${chaos.dungeonName!.zh}」`,
    );
  });

  it('histoire et origine mêlées : chaque condition dit son mode (R-081)', () => {
    const mixed = ENTRIES.find(
      (e) => new Set(e.requirements.map((r) => r.mode)).size > 1 && e.requirements.length === 2,
    )!;
    const [a, b] = mixed.requirements;
    const name = (m: string | undefined, lang: 'en' | 'jp') =>
      ({
        en: { story: 'Story', origin: 'Origin Story' },
        jp: { story: 'ストーリー', origin: 'オリジンストーリー' },
      })[lang][m as 'story'];
    expect(unlockConditionText(mixed.contentType, 'en')).toBe(
      `${a.stage} "${a.dungeonName!.en}" (${name(a.mode, 'en')}) or ${b.stage} "${b.dungeonName!.en}" (${name(b.mode, 'en')})`,
    );
    expect(unlockConditionText(mixed.contentType, 'jp')).toBe(
      `${a.stage}「${a.dungeonName!.jp}」（${name(a.mode, 'jp')}） または ${b.stage}「${b.dungeonName!.jp}」（${name(b.mode, 'jp')}）`,
    );
    // fr : « Histoire d'origine » (sevih, 13/12, R-083).
    expect(unlockConditionText(mixed.contentType, 'fr')).toContain(
      a.mode === 'origin' || b.mode === 'origin' ? "(Histoire d'origine)" : '(Story)',
    );
  });

  it('plusieurs conditions : « A ou B », dans l’ordre de la table', () => {
    // Un seul mode : pas de note de mode (cf. le test précédent).
    const multi = ENTRIES.find(
      (e) =>
        e.requirements.length > 1 &&
        e.requirements.every((r) => r.stage) &&
        new Set(e.requirements.map((r) => r.mode)).size === 1,
    )!;
    const [a, b] = multi.requirements;
    expect(unlockConditionText(multi.contentType, 'fr')).toBe(
      `${a.stage} « ${a.dungeonName!.fr} » ou ${b.stage} « ${b.dungeonName!.fr} »`,
    );
  });

  it('stage sans code : le titre seul ; ContentType inconnu : undefined', () => {
    const noStage = ENTRIES.find(
      (e) =>
        e.requirements.length === 1 &&
        !e.requirements[0].stage &&
        !e.requirements[0].floor &&
        !e.lockText,
    )!;
    expect(unlockConditionText(noStage.contentType, 'en')).toBe(
      `"${noStage.requirements[0].dungeonName!.en}"`,
    );
    expect(unlockConditionText('NOPE', 'en')).toBeUndefined();
  });

  it.each(['ADVENTURE_LICENSE', 'PVE_TOWER_HARD'])(
    '%s : la phrase de l’écran de verrouillage, sans point final',
    (type) => {
      const { lockText } = getUnlockEntry(type)!;
      for (const lang of ['en', 'fr', 'es', 'jp', 'kr', 'zh'] as const) {
        const text = unlockConditionText(type, lang)!;
        expect(text, lang).not.toMatch(/[.。]$/);
        // Le jeu oublie parfois le point final (fr et es de PVE_TOWER_HARD).
        expect([text, `${text}.`, `${text}。`], lang).toContain(lockText![lang]);
      }
    },
  );

  it('PVE_TOWER_HARD : Skyward Tower 100F, pas le stage de la table (R-184)', () => {
    expect(getUnlockEntry('PVE_TOWER_HARD')!.requirements[0].stage).toBeTruthy();
    expect(unlockConditionText('PVE_TOWER_HARD', 'en')).toBe(
      'Unlocks upon clearing Skyward Tower 100F on Normal difficulty',
    );
  });

  it('un `lockText` qui cite un stage cède la place aux conditions de la table', () => {
    for (const lang of ['en', 'jp'] as const) {
      const text = unlockConditionText('PVE_TOWER', lang);
      for (const r of getUnlockEntry('PVE_TOWER')!.requirements) expect(text).toContain(r.stage);
    }
  });

  it('IRREGULAR_CHASE : le Floor à finir, jamais la coordonnée du nœud', () => {
    expect(
      Object.fromEntries(
        (['en', 'fr', 'es', 'jp', 'kr', 'zh'] as const).map((l) => [
          l,
          unlockConditionText('IRREGULAR_CHASE', l),
        ]),
      ),
    ).toEqual({
      en: 'Clear Floor 1 of Infiltration Operation',
      fr: "Terminer le 1er étage de « Op. d'infiltration »",
      es: 'Supera el Piso 1 de Op. de Infiltración',
      jp: '侵入殲滅戦のフロア1をクリア',
      kr: '침투 섬멸전 플로어 1 클리어',
      zh: '通关渗透歼灭战第1层',
    });
  });

  it('sans condition lisible : undefined (le tag passe en rouge)', async () => {
    vi.resetModules();
    vi.doMock('@data/generated/unlock-content.json', () => ({
      default: { entries: [{ contentType: 'EMPTY', requirements: [] }] },
    }));
    const fresh = await import('@/lib/data/unlock-content');
    expect(fresh.unlockConditionText('EMPTY', 'en')).toBeUndefined();
    vi.doUnmock('@data/generated/unlock-content.json');
  });
});
