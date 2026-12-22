// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { LANGS } from '@/lib/i18n/config';
import { NOT_FOUND_SCRIPT } from './NotFoundScript';

const run = (hostname: string, pathname = '/zz') => {
  document.body.innerHTML = LANGS.map(
    (l) => `<div data-404="${l}"${l === 'en' ? '' : ' hidden'}></div>`,
  ).join('');
  document.documentElement.lang = 'en';
  new Function('location', NOT_FOUND_SCRIPT)({ hostname, pathname });
  const shown = [...document.querySelectorAll<HTMLElement>('[data-404]')].filter((e) => !e.hidden);
  return [shown.map((e) => e.getAttribute('data-404')).join(), document.documentElement.lang];
};

it('langue du sous-domaine, du préfixe, ou anglais', () => {
  expect(run('fr.outerpedia.com')).toEqual(['fr', 'fr']);
  expect(run('jp.outerpedia.com')).toEqual(['jp', 'ja']);
  expect(run('outerpedia.com')).toEqual(['en', 'en']);
  expect(run('outerpedia.com', '/constructor')).toEqual(['en', 'en']);
  expect(run('localhost', '/kr/zz')).toEqual(['kr', 'ko']);
});
