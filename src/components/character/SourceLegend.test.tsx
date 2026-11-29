// @vitest-environment happy-dom
/** Légende des badges de source (A91) : seules les sortes présentes sont listées. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SourceLegend, type SourceLegendLabels } from './SourceLegend';
import type { ClientEffect } from './EffectChips';

const LABELS: SourceLegendLabels = {
  burst: { badge: 'Burst N', text: 'only when bursting' },
  transcend: { badge: 'N★', text: 'unlocked at that Transcendence' },
  ee: { badge: 'EE', text: 'from the EE' },
  ee10: { badge: 'EE +10', text: 'from the EE at +10' },
};
const fx = (source?: ClientEffect['source']): ClientEffect => ({
  family: 'stat',
  category: 'buff',
  tooltip: 'x',
  source,
});
const html = (effects: ClientEffect[]) =>
  renderToStaticMarkup(<SourceLegend effects={effects} labels={LABELS} />);

describe('SourceLegend', () => {
  it('ne rend rien sans badge', () => {
    expect(html([fx()])).toBe('');
  });
  it('liste seulement les sortes présentes', () => {
    const out = html([fx({ kind: 'burst', level: 3 }), fx({ kind: 'ee', level: 10 })]);
    expect(out).toContain('Burst N');
    expect(out).toContain('EE +10');
    expect(out).not.toContain('N★');
    expect(out).not.toContain('>EE<');
  });
  it('compte aussi les sources secondaires (also)', () => {
    const out = html([fx({ kind: 'burst', level: 1, also: [{ kind: 'transcend', level: 2 }] })]);
    expect(out).toContain('N★');
  });
});
