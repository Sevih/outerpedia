// @vitest-environment happy-dom
/**
 * La barre des tags inline de quick dans un document : une ref `disabled` (une
 * valeur du jeu absente de ce patch, R-103) se montre grisée et ne s'insère ni
 * au clic ni par Entrée — posée dans un guide en mode strict, elle ferait
 * tomber la page.
 */
import { describe, expect, it } from 'vitest';
import { installTagBar } from './ui/tag-bar.mjs';

const REFS = {
  character: [{ value: 'Rin', label: 'Rin' }],
  gameValue: [
    {
      value: 'ether-daily-mission-event',
      label: 'ether-daily-mission-event (absente de ce patch)',
      disabled: true,
    },
    { value: 'character-max-level', label: 'character-max-level (120)' },
  ],
};

const settle = () => new Promise((r) => setTimeout(r, 0));
const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

describe('tag-bar — une valeur absente de ce patch (R-103)', () => {
  it('grisée, ni cliquable ni prise par Entrée ; la suivante s’insère', async () => {
    document.body.innerHTML = '<textarea data-inline></textarea>';
    installTagBar({ getJson: async () => REFS, esc });
    const field = document.querySelector('textarea') as HTMLTextAreaElement;
    field.focus();
    field.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    const open = () =>
      (document.querySelector('#tag-bar [data-tk="V"]') as HTMLButtonElement).click();
    open();
    await settle();
    await settle();

    const opts = [...document.querySelectorAll<HTMLButtonElement>('#tag-bar .tag-bar-opt')];
    expect(opts.map((o) => [o.dataset.v, o.disabled])).toEqual([
      ['ether-daily-mission-event', true],
      ['character-max-level', false],
    ]);
    // Un clic sur l'option grisée (sur son libellé) n'insère rien.
    (opts[0].querySelector('span') as HTMLElement).click();
    opts[0].click();
    expect(field.value).toBe('');

    // Entrée dans la recherche : la première option INSÉRABLE.
    const q = document.querySelector('#tag-bar .tag-bar-q') as HTMLInputElement;
    q.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(field.value).toBe('{V/character-max-level}');
  });
});
