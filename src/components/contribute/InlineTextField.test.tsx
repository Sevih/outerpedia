// @vitest-environment happy-dom
/**
 * Le sélecteur du champ éditorial inline : une ref `disabled` (une valeur du
 * jeu absente de ce patch, R-103) se montre grisée, `aria-disabled`, et ne
 * s'insère pas — posée dans un guide en mode strict, elle ferait tomber la
 * page. La suivante s'insère comme avant.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InlineRefs } from '@/lib/admin/inline-refs';
import { InlineTextField } from './InlineTextField';

// L'aperçu passe par une server action : hors sujet ici.
vi.mock('@/lib/admin/inline-preview-actions', () => ({
  renderInlinePreview: async () => ({ segments: [], checks: [] }),
  renderInlineBatch: async () => [],
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const REFS = {
  gameValue: [
    {
      value: 'ether-daily-mission-event',
      label: 'ether-daily-mission-event (absente de ce patch)',
      disabled: true,
    },
    { value: 'character-max-level', label: 'character-max-level (120)' },
  ],
} as unknown as InlineRefs;

describe('InlineTextField — une valeur absente de ce patch (R-103)', () => {
  it('grisée, aria-disabled, pas insérable ; la suivante s’insère', () => {
    const onChange = vi.fn();
    act(() => root.render(<InlineTextField value="" onChange={onChange} refs={REFS} lang="en" />));
    const token = [...host.querySelectorAll('button')].find((b) => b.textContent === '+Value');
    expect(token).toBeDefined();
    act(() => token!.click());
    const opts = [...host.querySelectorAll('button')].filter(
      (b) =>
        b.textContent?.includes('ether-daily-mission-event') ||
        b.textContent?.includes('character-max-level'),
    );
    expect(opts.map((o) => [o.disabled, o.getAttribute('aria-disabled')])).toEqual([
      [true, 'true'],
      [false, null],
    ]);
    act(() => opts[0].click());
    expect(onChange).not.toHaveBeenCalled();
    act(() => opts[1].click());
    expect(onChange).toHaveBeenCalledWith('{V/character-max-level}');
  });
});
