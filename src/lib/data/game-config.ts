/**
 * Accès à `data/generated/game-config.json` : constantes de `GameConfigTemplet`
 * en liste blanche (niveau max, stamina d'exploration, Ether…). Import statique
 * figé, comme les autres accesseurs. Une clé absente rend `undefined`.
 */
import configData from '@data/generated/game-config.json';

const CONFIG = (configData as { config?: Record<string, unknown> }).config ?? {};

/** Constante entière du jeu, `undefined` si absente ou non numérique. */
export function getGameConfig(key: string): number | undefined {
  const v = CONFIG[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}
