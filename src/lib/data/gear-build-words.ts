/**
 * Les mots d'un nom de build (`buildName`) dans une langue : noms courts des
 * sets, tels que datagen les donne, et libellés des mentions, des locales.
 */
import type { BuildTag, LangDict } from '@contracts';
import type { TFunction } from '@/i18n';
import { lRec } from '@/lib/i18n/localize';
import type { Lang } from '@/lib/i18n/config';
import type { BuildNameWords } from '@/lib/gear-build-name';
import setsData from '@data/generated/equipment/sets.json';

const SETS = setsData as unknown as Record<string, { name: LangDict; shortName?: LangDict }>;

/** Clé de traduction de chaque mention ; celles qui existaient déjà sont reprises. */
export const BUILD_TAG_KEY = {
  pve: 'page.character.gear.build.tag.pve',
  pvp: 'page.character.gear.build.tag.pvp',
  dps: 'filters.roles.dps',
  'sub-dps': 'page.character.gear.build.tag.sub-dps',
  support: 'filters.roles.support',
  tank: 'page.character.gear.build.tag.tank',
  'guild-raid': 'progress.task.guild-raid',
  singularity: 'equip.chaos.content.singularity',
  immortality: 'page.character.gear.build.tag.immortality',
} as const satisfies Record<BuildTag, string>;

/** Nom court d'un set (« Speed », pas « Speed Set ») ; l'id s'il est inconnu. */
export function setShortName(id: string, lang: Lang): string {
  const s = SETS[id];
  if (!s) return id;
  // Sans nom court dans les tables : le nom anglais sans « Set », les noms
  // traduits portant « Ensemble », « 套装 »… à des places diverses.
  const short = s.shortName && (lRec(s.shortName, lang) || s.shortName.en);
  return short || s.name.en.replace(/\s+set$/i, '');
}

export function buildNameWords(lang: Lang, t: TFunction): BuildNameWords {
  return {
    set: (id) => setShortName(id, lang),
    tag: (tag) => (Object.hasOwn(BUILD_TAG_KEY, tag) ? t(BUILD_TAG_KEY[tag as BuildTag]) : tag),
    mix: (set) => t('page.character.gear.build.mix', { set }),
  };
}
