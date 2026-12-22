/**
 * Ce que les tests de l'interface partagent : la coquille assemblée, les fenêtres
 * happy-dom (refermées après chaque test) et les vignettes de perso. Un fichier
 * de test par onglet, `ui-<onglet>.test.ts`.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach } from 'vitest';

export const UI = resolve(import.meta.dirname, 'ui');

/** Comme `server.ts` : `tabs/<nom>.html`, ou `null` s'il manque. */
export const readTab = (name: string): string | null => {
  const file = resolve(UI, 'tabs', `${name}.html`);
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
};
export const shell = (): string => readFileSync(resolve(UI, 'index.html'), 'utf8');

/**
 * Les fenêtres happy-dom qu'un test ouvre, FERMÉES après lui : un fichier de test
 * tourne dans UN processus, et une page assemblée (dix-neuf onglets) reste en
 * mémoire tant que sa fenêtre est ouverte — à la trois-centième page, le tas
 * de Node (4 Go) débordait (12/10, lot F23 : sept pages de plus suffisaient).
 */
const windows: Window[] = [];
export const openWindow = (...args: ConstructorParameters<typeof Window>): Window => {
  const w = new Window(...args);
  windows.push(w);
  return w;
};
afterEach(async () => {
  for (const w of windows.splice(0)) await w.happyDOM.close();
});

/** Une ligne de `/api/character/roster` : ce que la vignette lit d'un perso. */
export interface RosterHero {
  id: string;
  name: string;
  element: string;
  class: string;
  subClass: string;
  rarity: number;
}
/** Un 3★ feu striker, sauf mention. */
export const rosterHero = (
  id: string,
  name: string,
  over: Partial<RosterHero> = {},
): RosterHero => ({
  id,
  name,
  element: 'fire',
  class: 'striker',
  subClass: '',
  rarity: 3,
  ...over,
});
/** Un 2★ eau mage : une vignette qui ne se confond pas avec celle de `rosterHero`. */
export const RARE_MAGE = { rarity: 2, element: 'water', class: 'mage' };
/** `/api/character/roster` qui ne répond pas : le moteur, un quick lancé avant l'onglet. */
export const ROSTER_DOWN = {
  ok: false,
  status: 500,
  json: async () => ({ error: 'roster illisible' }),
};
/** Combien de fois une page a lu le roster. */
export const rosterReads = (fetch: { mock: { calls: unknown[][] } }): number =>
  fetch.mock.calls.filter(([path]) => path === '/api/character/roster').length;
/** Ce qu'une vignette montre de son perso : le fond, l'élément, la classe — `null` pour ce qu'elle n'a pas. */
export const tileLook = (ht: Element | null | undefined): (string | null)[] => [
  ht?.querySelector('.ht-bg')?.getAttribute('src')?.replace(/^.*\//, '') ?? null,
  ht?.querySelector('.ht-el')?.getAttribute('data-el') ?? null,
  ht?.querySelector('.ht-cls')?.getAttribute('src')?.replace(/^.*\//, '') ?? null,
];
export const TILE_FULL = ['CT_Slot_Unique.webp', 'fire', 'CT_Class_Striker.webp'];
export const TILE_RARE_MAGE = ['CT_Slot_Rare.webp', 'water', 'CT_Class_Mage.webp'];
/** Le perso hors du roster, ou le roster pas lu : le fond gris, pas de coin. */
export const TILE_NEUTRAL = ['TI_Slot_Normal.webp', null, null];
