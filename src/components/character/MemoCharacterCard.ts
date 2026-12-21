import { memo } from 'react';
import { CharacterCard } from './CharacterCard';

/**
 * `CharacterCard` mémorisée, pour les grilles filtrées (tier lists,
 * `/characters`) : à chaque clic de filtre, les cartes qui restent ne se
 * re-rendent plus (diagnostic perf du 17/12, point 7 : 3 800 éléments refaits
 * par clic sur `/tierlistpve`). Leurs props sont des chaînes, des nombres et
 * le tableau `tags` de la rangée, stable d'un rendu à l'autre.
 */
export const MemoCharacterCard = memo(CharacterCard);
