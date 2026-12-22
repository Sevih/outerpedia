import LZString from 'lz-string';

/** Un id de héros par emplacement (haut, gauche, droite, bas), `null` si vide. */
export type TeamState = (string | null)[];

/** Format des liens partagés : contrat public, des liens circulent. */
interface CompactTeam {
  t?: string[];
  o?: string;
  n?: string;
}

/** Équipe → `?z=…`, chaîne vide pour une équipe vierge. */
export function encodeTeam(team: TeamState, chainOrder: number[], name: string): string {
  const compact: CompactTeam = {};
  const ids = team.map((id) => id ?? '');
  if (ids.some(Boolean)) compact.t = ids;
  const order = chainOrder.join('');
  if (order !== '0123') compact.o = order;
  if (name) compact.n = name;
  if (!Object.keys(compact).length) return '';
  return `?z=${LZString.compressToEncodedURIComponent(JSON.stringify(compact))}`;
}

/**
 * `?z=` (lz-string) ou l'ancien `?t=…&o=…&n=…` → équipe. `null` sans équipe ou
 * sur un lien illisible ; un héros inconnu laisse son emplacement vide.
 */
export function decodeTeam(
  search: string,
  known: (id: string) => boolean,
): { team?: TeamState; order?: number[]; name?: string } | null {
  const params = new URLSearchParams(search);
  let raw: CompactTeam | null = null;
  const z = params.get('z');
  if (z) {
    try {
      raw = JSON.parse(LZString.decompressFromEncodedURIComponent(z) || 'null') as CompactTeam;
    } catch {
      raw = null;
    }
  } else if (params.get('t')) {
    raw = {
      t: params.get('t')!.split(','),
      o: params.get('o') ?? undefined,
      n: params.get('n') ?? undefined,
    };
  }
  if (!raw || typeof raw !== 'object') return null;
  const out: { team?: TeamState; order?: number[]; name?: string } = {};
  if (Array.isArray(raw.t)) {
    out.team = raw.t.slice(0, 4).map((id) => (known(id) ? id : null));
    while (out.team.length < 4) out.team.push(null);
  }
  // Une PERMUTATION de 0..3, pas quatre chiffres quelconques : `0000` donnait
  // quatre fois le même slot, irréparable par l'échange à deux clics.
  if (typeof raw.o === 'string' && /^[0-3]{4}$/.test(raw.o) && new Set(raw.o).size === 4)
    out.order = raw.o.split('').map(Number);
  if (typeof raw.n === 'string' && raw.n) out.name = raw.n.slice(0, 100);
  return out;
}
