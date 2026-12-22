/**
 * version — comparer deux versions du client, PUR et sans chemin : partagé par
 * la garde du pull Steam (`extract/pull-steam.ts`) et la décision de re-dump
 * (`refresh.ts`), qui ne doivent jamais faire reculer `.gamedata`.
 *
 * Deux formes de version côté jeu :
 *   - à segments (`resVersion` « 1.11.702 » de `manifest.dat`, version
 *     applicative « 1.4.22 ») : comparée segment par segment, en NOMBRES
 *     (« 1.11.10 » > « 1.11.9 », ce qu'un tri de chaînes inverserait) ;
 *   - le `buildid` Steam (« 26798910 ») : un entier.
 *
 * Toute valeur absente ou illisible renvoie `null` : la comparaison n'est pas
 * décidable, et c'est à l'appelant de dire ce qu'il en fait — jamais un
 * « plus ancien » par défaut.
 */

/** Signe de `a` par rapport à `b` : -1 plus ancien, 0 égal, 1 plus récent. */
export type Order = -1 | 0 | 1;

const sign = (n: number): Order => (n < 0 ? -1 : n > 0 ? 1 : 0);

/**
 * `a` face à `b`, versions à segments numériques (`1.11.702`). Les segments
 * manquants valent 0 (« 1.4 » = « 1.4.0 »). `null` si l'une est absente ou porte
 * un segment non numérique (« inconnue », « 1.4.x »).
 */
export function compareVersion(
  a: string | null | undefined,
  b: string | null | undefined,
): Order | null {
  const parse = (v: string | null | undefined): number[] | null => {
    if (!v) return null;
    const parts = v.trim().split('.');
    return parts.every((p) => /^\d+$/.test(p)) ? parts.map(Number) : null;
  };
  const pa = parse(a);
  const pb = parse(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return sign(d);
  }
  return 0;
}

/**
 * PATCH MAJEUR d'une `resVersion` : « 1.11.902 » → « 1.11.9 ». Le jeu numérote un
 * patch par centaine et ses hotfix à la suite (06/10/2026 : 1.11.401, puis .402
 * et .406 ; 20/10 : 1.11.500, puis .502 ; 22/12 : 1.11.902). `null` si la
 * version est absente ou illisible.
 */
export function majorPatch(v: string | null | undefined): string | null {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(v?.trim() ?? '');
  return m ? `${m[1]}.${m[2]}.${Math.floor(Number(m[3]) / 100)}` : null;
}

/** `a` face à `b`, `buildid` Steam entiers. `null` si l'un est absent ou non numérique. */
export function compareBuildId(
  a: string | null | undefined,
  b: string | null | undefined,
): Order | null {
  const ok = (v: string | null | undefined): v is string => !!v && /^\d+$/.test(v.trim());
  if (!ok(a) || !ok(b)) return null;
  const ba = BigInt(a.trim());
  const bb = BigInt(b.trim());
  return ba < bb ? -1 : ba > bb ? 1 : 0;
}
