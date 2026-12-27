/**
 * Étiquettes des passifs de boss, telles que la page les envoie au navigateur :
 * jamais un identifiant interne (`BT_…`, `ST_…`, `TARGET_HAS_…`, `#1234`) ni un
 * gabarit non rempli, sur toutes les cibles du picker.
 */
import { isValidElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import type { DcChar } from './contracts';
import DamageCalculator from './index';
import { buildTargetTables } from './target-tables';

/** Persos que la page envoie au composant client. */
function charsOf(node: ReactNode): DcChar[] {
  return isValidElement(node) ? (node.props as { chars: DcChar[] }).chars : [];
}

describe('passifs de boss : étiquettes lisibles', () => {
  it.each(['en', 'jp'] as const)(
    '%s : aucun identifiant brut',
    async (lang) => {
      const { targets } = await buildTargetTables(lang);
      const passives = targets.flatMap((t) => t.passives ?? []);
      expect(passives.length).toBeGreaterThan(100);
      const raw = passives
        // Gain d'EXP : jamais un montant, l'écran tait ces passifs.
        .filter((p) => p.stat !== 'ST_GET_CHARACTER_EXP_RATE')
        .flatMap((p) => [p.label, p.cond ?? ''])
        .filter((s) => /[A-Z]{2,}_[A-Z]|[#{}]|undefined|NaN/.test(s));
      expect([...new Set(raw)]).toEqual([]);
    },
    60_000,
  );
});

describe('réductions de dégâts : dites par ce que la cible subit', () => {
  it.each([
    ['en', 'damage taken +100%'],
    ['fr', 'dégâts subis +100%'],
    ['jp', '受けるダメージ +100%'],
    ['kr', '받는 피해 +100%'],
    ['zh', '受到的伤害 +100%'],
    ['es', 'daño recibido +100%'],
  ] as const)(
    '%s : Meteos contre une Barrière, aucun double signe ailleurs',
    async (lang, expected) => {
      const { targets } = await buildTargetTables(lang);
      const passives = targets.flatMap((t) => t.passives ?? []);
      const barrier = passives.filter((p) => p.buffId === 'Singularity_Passive_Mete_A_1');
      expect(new Set(barrier.map((p) => p.label))).toEqual(new Set([expected]));
      // « Dégâts reçus - +50% », « - -100% » : un signe déjà dans le nom.
      expect(passives.map((p) => p.label).filter((s) => /[-+]\s*[-+]/.test(s))).toEqual([]);
    },
    60_000,
  );
});

describe('geas de Guild Raid', () => {
  it.each(['en', 'jp'] as const)(
    '%s : textes lisibles, cinq saisons, boss principal seulement',
    async (lang) => {
      const { targets, geas } = await buildTargetTables(lang);
      const chars = charsOf(await DamageCalculator({ lang }));
      expect(Object.keys(geas)).toEqual(['1', '2', '3', '4', '5']);
      const modes = new Set(targets.filter((t) => t.geas).map((t) => t.modeSlug));
      expect([...modes]).toEqual(['guild_raid_main_boss']);
      const all = Object.values(geas).flat();
      const texts = all.flatMap((g) => [g.desc, ...Object.values(g.conds ?? {})]);
      expect(texts.filter((s) => !s || /[A-Z]{2,}_[A-Z]|[#{}\\]|undefined/.test(s))).toEqual([]);
      // « Réservé à » se compare aux champs des persos : même vocabulaire.
      const known = new Set(chars.flatMap((c) => [c.element, c.cls]));
      expect(all.filter((g) => g.only !== undefined && !known.has(g.only))).toEqual([]);
      expect(all.some((g) => g.only === 'dark')).toBe(true);
      expect(all.some((g) => g.only === 'striker')).toBe(true);
    },
    60_000,
  );
});
