/**
 * État de `assets:push` (`datagen/assets/pushed.json`, clé → sha1, ou `src:` +
 * empreinte de la source pour l'audio) : ce qu'on y compare, et après un envoi.
 * À part de `assets-push.mjs`, qui s'exécute à l'import, pour être testable.
 */

/** Préfixe d'une valeur d'état qui désigne la SOURCE d'un fichier, pas ses octets. */
const SOURCE = 'src:';

/**
 * Remplace, pour l'audio, le sha1 des octets par l'empreinte de la SOURCE : le même
 * son encodé sur un autre PC donne un mp3 aux octets différents, qu'il ne faut pas
 * renvoyer (cf. datagen/extract/extract-audio.ts). Le reste du push n'y voit qu'une
 * valeur comme une autre : même diff, même `--full`, même `--prefix`.
 *
 * Une clé notée par sa source mais dont le staging ne connaît pas la source (pool
 * d'avant ce suivi) garde la valeur servie : on ne peut pas dire si elle a changé,
 * et ses octets ne le diraient pas non plus. Rendue dans `unknown`.
 *
 * @param {Map<string, string>} current staging, clé → sha1 des octets
 * @param {Record<string, string>} pushed état avant l'envoi
 * @param {Record<string, string>} sources clé → empreinte de source du staging
 * @returns {{ current: Map<string, string>, unknown: string[] }}
 */
export function withSources(current, pushed, sources) {
  /** @type {Map<string, string>} */
  const out = new Map();
  /** @type {string[]} */
  const unknown = [];
  for (const [key, hash] of current) {
    if (sources[key]) out.set(key, SOURCE + sources[key]);
    else if (pushed[key]?.startsWith(SOURCE)) {
      out.set(key, pushed[key]);
      unknown.push(key);
    } else out.set(key, hash);
  }
  return { current: out, unknown };
}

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
