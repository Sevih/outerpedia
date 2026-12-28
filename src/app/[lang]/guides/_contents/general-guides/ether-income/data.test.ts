/**
 * Les montants réguliers du calculateur viennent des tables par le registre
 * des valeurs du jeu (mêmes clés que le tag `{V/…}`), plus de chiffres tapés ;
 * la page se rend dans les six langues.
 */
import { describe, expect, it } from 'vitest';
import { LANGS } from '@/lib/i18n/config';
import { GAME_VALUES } from '@/lib/data/game-values';
import { renderAllTabs } from '../render-all-tabs';
import { DAILY_SOURCES, MONTHLY_SOURCES, WEEKLY_SOURCES } from './data';
import EtherIncomeGuide from './index';

const amount = (id: string): number | undefined =>
  [...DAILY_SOURCES, ...WEEKLY_SOURCES, ...MONTHLY_SOURCES].find((s) => s.id === id)?.amount;

describe('ether-income — montants lus dans les tables', () => {
  it.each([
    ['daily.missions', 'ether-daily-missions'],
    ['daily.freePack', 'ether-daily-free-pack'],
    ['daily.missionEvent', 'ether-daily-mission-event'],
    ['daily.antiparticle', 'ether-daily-antiparticle-max'],
    ['daily.arena', 'ether-daily-arena'],
    ['daily.myRoom', 'ether-daily-my-room'],
    ['weekly.freePack', 'ether-weekly-free-pack'],
    ['weekly.missions', 'ether-weekly-missions'],
    ['weekly.guildCheckin', 'ether-weekly-guild-checkin'],
    ['weekly.singularityMissions', 'ether-weekly-singularity-missions'],
    ['monthly.freePack', 'ether-monthly-free-pack'],
    ['monthly.checkin', 'ether-monthly-checkin'],
    ['monthly.surveyHub', 'ether-monthly-survey-hub'],
    ['monthly.jointMission', 'ether-monthly-joint-mission'],
  ])('%s = clé %s du registre', (id, key) => {
    expect(amount(id)).toBe(GAME_VALUES[key].get());
  });

  it.each(LANGS)('%s : la page se rend', async (lang) => {
    expect(renderAllTabs(await EtherIncomeGuide({ lang }))).not.toMatch(/\{V\//);
  });
});
