import { describe, expect, it, vi } from 'vitest';
import { LATE_PATH } from './actions/late-texts';
import { translateTexts, type TranslateTextsDeps } from './actions/translate';

/** « Traduire » : tout est injecté, ni moteur, ni disque, ni git. */
describe('translateTexts', () => {
  const results = [{ fr: 'Le coup' }];
  const deps = (over: Partial<TranslateTextsDeps> = {}) => ({
    translate: vi.fn(async () => ({ results, provider: 'deepl' as const, glossary: ['noms : 0'] })),
    confirm: vi.fn(() => [] as string[]),
    commitPaths: vi.fn(() => ({ ok: true, log: ['committé'] })),
    ...over,
  });

  it('une erreur du traducteur est rendue telle quelle : rien de confirmé, rien de committé', async () => {
    const d = deps({ translate: async () => ({ error: 'pas de clé' }) });
    expect(await translateTexts(['The hit'], d)).toEqual({ error: 'pas de clé' });
    expect(d.confirm).not.toHaveBeenCalled();
    expect(d.commitPaths).not.toHaveBeenCalled();
  });

  it('aucun retard confirmé : les traductions, sans commit', async () => {
    const d = deps();
    const out = await translateTexts(['The hit'], d);
    expect(out).toEqual({ results, provider: 'deepl', glossary: ['noms : 0'] });
    expect(d.confirm).toHaveBeenCalledWith(['The hit'], results);
    expect(d.commitPaths).not.toHaveBeenCalled();
  });

  it('un retard rendu à l’identique : la liste, elle seule, est committée', async () => {
    const d = deps({ confirm: vi.fn(() => [LATE_PATH]) });
    const out = await translateTexts(['The hit'], d);
    expect(d.commitPaths).toHaveBeenCalledExactlyOnceWith([LATE_PATH], 'chore(quick): textes à retraduire'); // prettier-ignore
    expect(out).toEqual({ results, provider: 'deepl', committed: true, glossary: ['noms : 0', 'committé'] }); // prettier-ignore
  });
});
