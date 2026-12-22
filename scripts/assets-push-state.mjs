/**
 * État de `assets:push` (`datagen/assets/pushed.json`, clé → sha1) après un envoi.
 * À part de `assets-push.mjs`, qui s'exécute à l'import, pour être testable.
 */

/**
 * L'état dit ce que l'edge SERT, pas seulement ce que R2 contient. Purge faite :
 * tout le staging y entre. Purge sautée (clés Cloudflare absentes) : une clé déjà
 * servie dont le contenu change GARDE son ancien sha1, donc le prochain push la
 * renvoie et la purge ; une clé neuve entre, l'edge n'en a aucune copie.
 *
 * @param {Record<string, string>} pushed état avant l'envoi
 * @param {Map<string, string>} current staging, clé → sha1
 * @param {boolean} purged l'edge a-t-il été purgé des clés envoyées ?
 * @returns {{ state: Record<string, string>, pending: string[] }} `pending` : clés
 *   envoyées sur R2 mais laissées à repousser
 */
export function nextPushedState(pushed, current, purged) {
  const merged = { ...pushed };
  /** @type {string[]} */
  const pending = [];
  for (const [key, hash] of current) {
    if (!purged && key in pushed && pushed[key] !== hash) pending.push(key);
    else merged[key] = hash;
  }
  const state = Object.fromEntries(Object.entries(merged).sort(([a], [b]) => a.localeCompare(b)));
  return { state, pending };
}
