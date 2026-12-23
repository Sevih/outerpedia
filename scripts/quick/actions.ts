/**
 * quick/actions — les DIX gestes du quotidien, sortis du panneau admin.
 *
 * Mettre à jour un code promo ou une bannière, déposer une 4-comic, ajouter une
 * vidéo, régler un rang, une reco d'équipement ou un nom court, curer un effet,
 * écrire une entrée du journal du site ne demandait
 * jusqu'ici RIEN de moins qu'un `pnpm dev` complet : `clean:all`
 * (suppression de `node_modules` + réinstallation) puis `dev-refresh` (pull
 * Steam, build de la proposition, collecte des images), pour finir par cliquer
 * dans l'admin. Des minutes de pipeline de données pour changer quatre lignes
 * de JSON.
 *
 * Ce module ne RÉIMPLÉMENTE rien : il rappelle les mêmes stores que les routes
 * admin (`loadCouponsForEdit`/`saveCouponsLive`, `saveBanners`/`publishBanners`,
 * `collectComics`, `upsertCharacterCurated`,
 * `upsertEeCurated`, `upsertGearReco`, `upsertEffectCurated`, `fetchMeta`…), sans Next et sans serveur de dev. Les alias `@/` et `@datagen/`
 * sont résolus par tsx via tsconfig.
 *
 * CE QUI PART EN PROD, ET COMMENT :
 *   - codes promo : la liste VIVANTE est sur R2 (le staff en ajoute aussi depuis
 *     Discord) ; l'écran la lit, puis l'écrit conditionnellement et purge
 *     l'edge (`lib/data/live-coupons`) → en ligne tout de suite, sans build.
 *     `coupons.json` committé n'en est que l'instantané ;
 *   - bannières : `banner.json` est écrit ici, puis poussé sur R2 et l'edge
 *     purgé (`runtime-publish`) — la home le lit en runtime → en ligne en
 *     ≤ 10 min, sans build ;
 *   - 4-comics : la galerie lit le manifeste R2 à la requête (cf. le docblock de
 *     `collect-comics`) → une BD apparaît dès le push R2 ;
 *   - vidéos : lues au RENDU, donc visibles seulement une fois le site rebâti ;
 *   - rangs et rôles : lus au RENDU eux aussi (les quatre tier lists) ;
 *   - fiche d'un perso (rangs, rôle, paliers, priorité de skills, tags, pros /
 *     cons, synergies) : le même curé, lu au RENDU lui aussi (tier lists,
 *     fiche du perso) — et les chips masquées ou ajoutées de ses skills
 *     (`character-skills.json`), lues au RENDU de même ;
 *   - recos d'équipement : lues au RENDU elles aussi (les fiches de perso) ;
 *   - noms courts et alias de recherche : lus au RENDU eux aussi (le libellé
 *     sous les cartes, le champ recherche des listes de persos) ;
 *   - effets (noms, descriptions, icônes, familles, masquage) : lus au RENDU
 *     eux aussi (chips des skills, glossaire, filtres de `/characters`) ;
 *   - journal du site : `changelog.json` est lu par import statique, donc au
 *     BUILD (la page `/changelog`, la home, le flux RSS).
 *
 * Les NEUF COMMITTENT, sans rien demander, et aucun ne pousse (cf.
 * `commitPaths`) : pousser à chaque geste lançait la CI à chaque geste. Le push
 * est un geste à part, le bouton « Pousser » de l'en-tête (`pushMain`), qui dit
 * combien de commits attendent (`gitState`). Il part quand même avec la CI : R2
 * avance la mise en ligne de la donnée vive, il ne dispense pas du déploiement
 * — le site bâti garde ses propres copies de tout ça.
 *
 * Un fichier par section dans `actions/`, tous réexportés d'ici : le serveur et
 * les tests n'importent que ce module. Ce que plusieurs sections partagent est
 * dans `actions/common`. Pas d'import en cercle entre elles.
 */
export * from './actions/common';
export * from './actions/git';
export * from './actions/coupons';
export * from './actions/banners';
export * from './actions/events';
export * from './actions/changelog';
export * from './actions/dashboard';
export * from './actions/proposal';
export * from './actions/comics';
export * from './actions/videos';
export * from './actions/ranks';
export * from './actions/character';
export * from './actions/names';
export * from './actions/gear-reco';
export * from './actions/effects';
export * from './actions/monsters';
export * from './actions/items';
export * from './actions/gamedata';
export * from './actions/guides';
export * from './actions/general-guides';
export * from './actions/extraction';
export * from './actions/extraction-sheets';
export * from './actions/freeze';
