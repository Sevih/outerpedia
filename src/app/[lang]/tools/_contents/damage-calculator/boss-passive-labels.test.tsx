/**
 * Étiquettes des passifs de boss, telles que la page les envoie au navigateur :
 * jamais un identifiant interne (`BT_…`, `ST_…`, `TARGET_HAS_…`, `#1234`) ni un
 * gabarit non rempli, sur toutes les cibles du picker.
 */
import { isValidElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import type { DcChar, DcGeas, DcTarget } from './contracts';
import DamageCalculator from './index';

interface PageProps {
  targets: DcTarget[];
  chars: DcChar[];
  geas: Record<string, DcGeas[]>;
}

/** Props du composant client : le seul élément qui reçoit `targets`. */
function propsOf(node: ReactNode): PageProps | undefined {
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = propsOf(n);
      if (hit) return hit;
    }
    return undefined;
  }
  if (!isValidElement(node)) return undefined;
  const props = node.props as Partial<PageProps> & { children?: ReactNode };
  return props.targets ? (props as PageProps) : propsOf(props.children);
}

describe('passifs de boss : étiquettes lisibles', () => {
  it.each(['en', 'jp'] as const)(
    '%s : aucun identifiant brut',
    async (lang) => {
      const { targets } = propsOf(await DamageCalculator({ lang }))!;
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

describe('geas de Guild Raid', () => {
  it.each(['en', 'jp'] as const)(
    '%s : textes lisibles, cinq saisons, boss principal seulement',
    async (lang) => {
      const { targets, chars, geas } = propsOf(await DamageCalculator({ lang }))!;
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
