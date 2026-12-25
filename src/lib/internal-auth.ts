/**
 * Garde des routes INTERNES (réseau Docker seulement, fermées à Internet par
 * Caddy) : jeton `Authorization: Bearer <secret>`, comparé à temps constant.
 * Le jeton est la dernière ligne de défense, pas la seule.
 */
import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';

/** Comparaison à temps constant (un `===` fuit la longueur du préfixe commun). */
function secretMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Moins de 32 caractères : trop court pour une route ouverte à Internet. */
const MIN_PUBLIC_KEY = 32;

/**
 * La requête porte-t-elle la clé `envName` ? Pour une route JOIGNABLE
 * d'Internet : variable absente ou trop courte = jamais.
 */
export function bearerMatches(request: Request, envName: string): boolean {
  const secret = process.env[envName];
  if (!secret || secret.length < MIN_PUBLIC_KEY) return false;
  const header = request.headers.get('authorization') ?? '';
  return header.startsWith('Bearer ') && secretMatches(header.slice(7), secret);
}

/**
 * `undefined` si la requête porte le bon jeton, sinon la réponse à renvoyer.
 * Variable absente = route FERMÉE (503) : on ne dégrade jamais en route ouverte.
 */
export function refuseUnlessBearer(request: Request, envName: string): NextResponse | undefined {
  const secret = process.env[envName];
  if (!secret) return NextResponse.json({ error: `${envName} absent` }, { status: 503 });

  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token || !secretMatches(token, secret)) {
    return NextResponse.json({ error: 'non autorisé' }, { status: 401 });
  }
  return undefined;
}
