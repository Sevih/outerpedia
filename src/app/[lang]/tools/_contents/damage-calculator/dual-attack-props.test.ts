/**
 * Saisie du Dual Attack préparée par la page : les stats que ce coup lit sont
 * demandées, et sa carte est toujours « dégâts ».
 */
import { beforeAll, describe, expect, it } from 'vitest';
import DamageCalculator from './index';
import type { Props } from './contracts';

let props: Props;
beforeAll(async () => {
  props = (await DamageCalculator({ lang: 'en' })).props as Props;
}, 60_000);

describe('saisie du Dual Attack', () => {
  // Stat lue par le SEUL Dual Attack chez ces trois héros ; Francesca n'en lit aucune.
  it.each([
    ['Leo', '2000042', ['def']],
    ['Tamara', '2000060', ['speed']],
    ['Sterope', '2000057', ['hp']],
    ['Francesca', '2000015', []],
  ])('%s : demande la stat que lit son coup', (_, id, wanted) => {
    const { statKeys } = props.chars.find((c) => c.id === id)!;
    expect(statKeys.filter((k) => ['def', 'speed', 'hp'].includes(k))).toEqual(wanted);
  });

  it('chaque kit a sa carte, en dernier, toujours offensive', () => {
    for (const [id, rows] of Object.entries(props.kits)) {
      expect(rows.at(-1), id).toMatchObject({ slot: 'DA', offensive: true });
      expect(
        rows.filter((r) => r.slot === 'DA'),
        id,
      ).toHaveLength(1);
    }
  });
});
