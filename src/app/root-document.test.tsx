// @vitest-environment happy-dom
/** `<html lang>` porte le code BCP 47, et l'écran d'erreur sait le relire dans chaque langue. */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { LANGS, LANGUAGES } from '@/lib/i18n/config';

const font = () => ({ variable: '' });
vi.mock('next/font/google', () => ({ Geist: font, Geist_Mono: font }));
vi.mock('next/font/local', () => ({ default: font }));

describe('langue du document', () => {
  it('sert `ja` et `ko`, jamais les clés internes `jp` et `kr`', async () => {
    const { RootDocument } = await import('./root-document');
    const langs = LANGS.map((lang) => RootDocument({ lang, children: null }).props.lang);
    expect(langs).toEqual(LANGS.map((l) => LANGUAGES[l].htmlLang));
    expect(langs).toEqual(expect.arrayContaining(['ja', 'ko']));
  });

  it('l’écran d’erreur est traduit dans chaque langue du site', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { default: ErrorScreen } = await import('./[lang]/error');
    const titles = [];
    for (const l of LANGS) {
      document.documentElement.lang = LANGUAGES[l].htmlLang;
      const host = document.createElement('div');
      const root = createRoot(host);
      await act(async () => root.render(<ErrorScreen error={new Error('x')} reset={() => {}} />));
      titles.push(host.querySelector('h1')?.textContent);
      await act(async () => root.unmount());
    }
    expect(new Set(titles).size).toBe(LANGS.length);
  });
});
