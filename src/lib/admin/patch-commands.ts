/**
 * Ce que la section « Patch » de quick et `scripts/commit.ts` disent de la même
 * façon : le format du message, le bump, les arguments de `pnpm commit` — et la
 * mise en lignes d'une sortie de commande. Côté PUR, aucun import Node : le
 * lancement (spawn, verrou) vit dans `patch-runner.ts`.
 */

/**
 * Format de message exigé (conventional commits, garde-fou 2026-07-16) : le
 * CHANGELOG se reconstruit du log git — « import MG », « guild raid & tower »
 * y ont creusé des trous impossibles à combler après coup (commits poussés).
 */
export const CONVENTIONAL =
  /^(feat|fix|docs|chore|refactor|perf|test|style|ci|build|revert)(\([^)]+\))?!?: .+/;

/** Les bumps de version qu'un flag ou la page peuvent demander. */
export const BUMPS = ['patch', 'minor', 'major'] as const;
export type Bump = (typeof BUMPS)[number];

export const isBump = (v: unknown): v is Bump =>
  typeof v === 'string' && (BUMPS as readonly string[]).includes(v);

/**
 * Lit `--bump patch|minor|major` dans les arguments de `commit.ts`. `null` si
 * le flag est absent (le prompt reste) ; LÈVE s'il est là sans valeur reconnue —
 * un bump mal tapé ne doit ni retomber sur le prompt (personne n'y répond quand
 * la commande vient de la page) ni passer pour « version inchangée ».
 */
export function parseBumpFlag(argv: readonly string[]): Bump | null {
  const i = argv.indexOf('--bump');
  if (i === -1) return null;
  const value = argv[i + 1];
  if (!isBump(value))
    throw new Error(
      `--bump : ${BUMPS.join(', ')} attendu${value === undefined ? '' : ` (reçu « ${value} »)`}.`,
    );
  return value;
}

/** Longueur maximale d'un message de commit venu de la page. */
export const COMMIT_MESSAGE_MAX = 200;

/**
 * Caractères refusés dans un message venu de la page. La route le passe en
 * ARGUMENT (jamais dans une chaîne de commande), mais `commit.ts` le relit en
 * aval dans un shell : son `git commit -m "<message>"` passe par `execSync`.
 * Entre guillemets doubles, `$`, l'accent grave et `\` restent actifs pour sh ;
 * `"` et `%` pour cmd (le fixe).
 */
const SHELL_ACTIVE = /["$`\\%]/;
// Retour à la ligne compris : un message de commit publié tient sur une ligne.
const CONTROL = /[\u0000-\u001f\u007f]/;

/** Motif du refus d'un message de commit, ou `null` s'il est acceptable. */
export function commitMessageError(message: unknown): string | null {
  if (typeof message !== 'string' || !message) return 'message de commit attendu.';
  if (CONTROL.test(message)) return 'le message tient sur une ligne, sans caractère de contrôle.';
  if (message.length > COMMIT_MESSAGE_MAX)
    return `message trop long (${message.length} caractères, ${COMMIT_MESSAGE_MAX} au plus).`;
  if (!CONVENTIONAL.test(message))
    return 'préfixe conventionnel exigé — ex. « chore(data): patch du 06/10 ».';
  if (SHELL_ACTIVE.test(message)) return 'caractères refusés dans le message : " $ ` \\ %.';
  return null;
}

/** Un commit demandé par la page, validé. */
export interface PublishRequest {
  message: string;
  bump: Bump;
}

/** Valide le corps du POST de commit : la demande, ou le motif du refus. */
export function parsePublishRequest(
  body: unknown,
): { ok: true; request: PublishRequest } | { ok: false; error: string } {
  if (body === null || typeof body !== 'object' || Array.isArray(body))
    return { ok: false, error: 'objet JSON attendu.' };
  const { message, bump } = body as Record<string, unknown>;
  const error = commitMessageError(message);
  if (error) return { ok: false, error };
  if (!isBump(bump)) return { ok: false, error: `bump attendu : ${BUMPS.join(', ')}.` };
  return { ok: true, request: { message: message as string, bump } };
}

/**
 * Arguments de `pnpm` pour le commit — un élément par argument, jamais une
 * chaîne. `--no-push` : `commit.ts` fait tout (contrôles, bump, images sur R2,
 * commit) SAUF le push git, qui déploie et reste un geste à part (« Pousser »).
 */
export const publishArgs = ({ message, bump }: PublishRequest): string[] => [
  'commit',
  '--msg',
  message,
  '--bump',
  bump,
  '--yes',
  '--no-push',
];

const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;

/** Retire les séquences ANSI : la sortie va dans une page, pas dans un terminal. */
export const stripAnsi = (text: string): string => text.replace(ANSI, '');

/**
 * Découpe un flux de texte en lignes. Les morceaux ne tombent pas sur des fins
 * de ligne : le reliquat attend la suite, et `flush` le rend à la fermeture. Un
 * retour chariot seul (barre de progression) vaut fin de ligne.
 */
export function createLineSplitter(emit: (line: string) => void): {
  push: (chunk: string) => void;
  flush: () => void;
} {
  let carry = '';
  return {
    push(chunk) {
      const lines = (carry + chunk).split(/\r\n|\n|\r(?!$)/);
      carry = lines.pop() ?? '';
      for (const line of lines) emit(line);
    },
    flush() {
      const rest = carry.replace(/\r$/, '');
      carry = '';
      if (rest) emit(rest);
    },
  };
}
