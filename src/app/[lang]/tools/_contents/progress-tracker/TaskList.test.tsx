/**
 * @vitest-environment happy-dom
 *
 * Chaque case du suivi se nomme, celles de la boutique et de l'atelier comprises :
 * leur nom vient du catalogue d'objets, pas de `labels.tasks` (audit du 22/12, 17).
 */
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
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
    stepAdd: '{name} : ajouter {n}',
    stepRemove: '{name} : retirer {n}',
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
      onAdjust={noop}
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

it('Token of Potential : −10 / +10 bornés, sans compter aussi comme un clic sur la ligne', () => {
  const ID = 'craft-weekly-personal-gift';
  const settings = createDefaultSettings();
  const calls = { increment: vi.fn(), adjust: vi.fn(), toggle: vi.fn() };
  const labels = {
    tasks: {},
    shopKeys: {},
    categories: {},
    duration: {},
    stepAdd: '{name} : ajouter {n}',
    stepRemove: '{name} : retirer {n}',
  } as unknown as TrackerLabels;
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const show = (count: number) =>
    act(() =>
      root.render(
        <TaskList
          type="weekly"
          view={{ ...EMPTY_PROGRESS, weekly: { [ID]: { count, lastUpdated: NOW } } }}
          settings={settings}
          now={NOW}
          labels={labels}
          assets={{ shopIcons: {}, items: {} } as never}
          seasonWindows={{}}
          bossTables={{
            fixedGuides: {},
            singularityGuides: {},
            singularityBosses: {},
            singularityExBuffs: {},
          }}
          onIncrement={calls.increment}
          onAdjust={calls.adjust}
          onToggle={calls.toggle}
          onSweepAll={noop}
          onToggleAllShop={noop}
          onToggleAllCraft={noop}
        />,
      ),
    );
  const click = (verb: string) =>
    act(() =>
      host
        .querySelector<HTMLElement>(`[aria-label="1 x Token of Potential : ${verb} 10"]`)!
        .click(),
    );

  show(0);
  click('retirer');
  expect(calls.adjust).not.toHaveBeenCalled();
  click('ajouter');
  expect(calls.adjust).toHaveBeenLastCalledWith(ID, 'weekly', 10);
  show(300);
  click('retirer');
  expect(calls.adjust).toHaveBeenLastCalledWith(ID, 'weekly', -10);
  click('ajouter');
  expect(calls.adjust).toHaveBeenCalledTimes(2);
  expect(calls.increment).not.toHaveBeenCalled();
  expect(calls.toggle).not.toHaveBeenCalled();
  act(() => root.unmount());
  host.remove();
});
