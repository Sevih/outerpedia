/**
 * Un patch sans mission d'événement quotidienne écrit `daily.missionEvent: null`
 * dans ether-income.json : le lecteur rend `undefined`, la clé `{V/…}` s'affiche
 * en rouge, et seule la lecture stricte lève (comme une clé inconnue).
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { TFunction } from '@/i18n';
import { parseText, type ParseCtx } from '@/lib/parse-text';
import { etherAmount } from './ether-income';
import { gameValueText } from './game-values';

vi.mock('@data/generated/ether-income.json', () => ({
  default: { sources: { 'daily.missions': 50, 'daily.missionEvent': null } },
}));

const ctx: ParseCtx = { lang: 'en', t: ((k: string) => k) as TFunction };
const TAG = '{V/ether-daily-mission-event}';

describe('ether-income — missionEvent à null', () => {
  it('le lecteur rend undefined, les autres sources restent lues', () => {
    expect(etherAmount('daily.missionEvent')).toBeUndefined();
    expect(etherAmount('daily.missions')).toBe(50);
    expect(gameValueText('ether-daily-mission-event', 'en')).toBeUndefined();
  });

  it('rouge en tolérant, exception en strict', () => {
    expect(renderToStaticMarkup(<>{parseText(TAG, ctx)}</>)).toContain('text-red-500');
    expect(() => parseText(TAG, { ...ctx, strict: true })).toThrow(/ether-daily-mission-event/);
  });
});
