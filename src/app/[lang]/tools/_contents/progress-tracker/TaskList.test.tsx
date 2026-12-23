/**
 * Chaque case du suivi se nomme, celles de la boutique et de l'atelier comprises :
 * leur nom vient du catalogue d'objets, pas de `labels.tasks` (audit du 22/12, 17).
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import type { TrackerLabels } from './contracts';
import { TASK_DEFINITIONS, TASK_TYPES } from './tasks';
import { TaskList } from './TaskList';
import { createDefaultSettings, EMPTY_PROGRESS, reconcileProgress } from './tracker';

const NOW = Date.UTC(2026, 6, 15, 10);
const noop = () => {};

it.each(TASK_TYPES)('%s : aucune case sans nom', (type) => {
  const settings = createDefaultSettings();
  // Comme le serveur : un libellé pour les tâches sans objet, rien pour les autres.
  const tasks = Object.fromEntries(
    Object.values(TASK_DEFINITIONS[type])
      .filter((def) => !def.shopItemKey)
      .map((def) => [def.id, `Tâche ${def.id}`]),
  );
  const labels = {
    tasks,
    shopKeys: {},
    categories: { task: 'Tâches', craft: 'Atelier', shop: 'Boutique' },
    duration: { day: '{n} j', hour: '{n} h', minute: '{n} min', second: '{n} s' },
  } as unknown as TrackerLabels;
  const html = renderToStaticMarkup(
    <TaskList
      type={type}
      view={reconcileProgress(EMPTY_PROGRESS, settings, NOW)}
      settings={settings}
      now={NOW}
      labels={labels}
      assets={{ shopIcons: {}, items: { Stamina: { name: 'Endurance', icon: null } } } as never}
      seasonWindows={{}}
      bossTables={{
        fixedGuides: {},
        singularityGuides: {},
        singularityBosses: {},
        singularityExBuffs: {},
      }}
      onIncrement={noop}
      onToggle={noop}
      onSweepAll={noop}
      onToggleAllShop={noop}
      onToggleAllCraft={noop}
    />,
  );
  const boxes = html.match(/<input[^>]*type="checkbox"[^>]*>/g) ?? [];
  expect(boxes.length).toBeGreaterThan(3);
  expect(boxes.filter((b) => !/aria-label="[^"]+"/.test(b))).toEqual([]);
  if (type === 'daily') expect(html).toContain('aria-label="50 x Endurance"');
});
