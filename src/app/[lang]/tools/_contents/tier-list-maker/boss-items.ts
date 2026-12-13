import type { Lang } from '@/lib/i18n/config';
import { lRec } from '@/lib/i18n/localize';
import { loadDataJson } from '@/lib/data/disk';
import { monsterIconSrc } from '@/lib/data/monsters';
import type { Monster } from '@contracts';
import type { TierItem } from './contracts';
import { buildSearchText } from './pool-filter';

/**
 * Pool des boss : monstres `type: 'boss'` RÉFÉRENCÉS par au moins une
 * rencontre, dédupliqués par icône (même règle que la collecte de leurs
 * portraits dans datagen/assets/manifest.ts — garder les deux alignées).
 */
export function buildBossItems(lang: Lang): TierItem[] {
  const monsters =
    loadDataJson<Record<string, Monster & { type?: string }>>('generated/monsters.json');
  const encounters = loadDataJson<Record<string, { monsters?: { id: string }[] }>>(
    'generated/encounters.json',
  );
  const referenced = new Set<string>();
  for (const enc of Object.values(encounters))
    for (const mo of enc.monsters ?? []) referenced.add(mo.id);

  const seen = new Set<string>();
  const items: TierItem[] = [];
  for (const [id, m] of Object.entries(monsters)) {
    if (m.type !== 'boss' || !referenced.has(id) || seen.has(m.icon)) continue;
    seen.add(m.icon);
    const label = lRec(m.name, lang);
    items.push({
      key: `b${m.icon}`,
      label,
      img: monsterIconSrc(m),
      element: m.element,
      cls: m.class,
      search: buildSearchText(label),
    });
  }
  return items.sort((a, b) => a.label.localeCompare(b.label));
}
