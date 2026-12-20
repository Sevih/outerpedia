/**
 * Étiquettes des passifs de boss, telles que la page les envoie au navigateur :
 * jamais un identifiant interne (`BT_…`, `ST_…`, `TARGET_HAS_…`, `#1234`) ni un
 * gabarit non rempli, sur toutes les cibles du picker.
 */
import { isValidElement, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import type { DcTarget } from './contracts';
import DamageCalculator from './index';

/** Props du composant client : le seul élément qui reçoit `targets`. */
function targetsOf(node: ReactNode): DcTarget[] | undefined {
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = targetsOf(n);
      if (hit) return hit;
    }
    return undefined;
  }
  if (!isValidElement(node)) return undefined;
  const props = node.props as { targets?: DcTarget[]; children?: ReactNode };
  return props.targets ?? targetsOf(props.children);
}

describe('passifs de boss : étiquettes lisibles', () => {
  it.each(['en', 'jp'] as const)(
    '%s : aucun identifiant brut',
    async (lang) => {
      const targets = targetsOf(await DamageCalculator({ lang }));
      const passives = targets!.flatMap((t) => t.passives ?? []);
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
