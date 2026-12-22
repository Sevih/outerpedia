/**
 * fetch-retry — `fetch` qui réessaie quand le serveur est lent ou instable.
 *
 * Le serveur d'annonces du jeu (WordPress, Séoul) refuse parfois la connexion
 * au-delà du délai de connexion de Node (10 s, `UND_ERR_CONNECT_TIMEOUT`), puis
 * répond normalement quelques secondes plus tard (constaté le 03/12/2026 :
 * échec, puis 302 en 30 s). Un seul essai faisait tomber `pnpm getNews`.
 *
 * Réessaie sur une erreur RÉSEAU (fetch qui jette : délai de connexion, socket
 * coupée, délai total dépassé) et sur un statut 429 ou 5xx. Un autre statut
 * (404, le 400 de fin de pagination de WordPress…) est rendu tel quel au premier
 * essai : c'est une réponse, pas une panne.
 */

export interface RetryOptions {
  /** Essais au total, le premier compris. */
  attempts?: number;
  /** Attente avant chaque nouvel essai, en ms (la dernière valeur sert ensuite). */
  delaysMs?: number[];
  /** Délai TOTAL d'un essai (connexion + réponse), en ms. */
  timeoutMs?: number;
  /** Injectables pour les tests. */
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  /** Appelé avant chaque nouvel essai (journal). */
  onRetry?: (info: { attempt: number; reason: string; url: string }) => void;
}

/**
 * Réglage patient, pour un appel dont l'échec arrête tout le script : 5 essais,
 * 110 s d'attente en tout (plus la durée des essais). Le 22/12/2026, pendant une
 * maintenance du jeu, 3 essais en 40 s ont échoué ; le serveur répondait une
 * minute plus tard.
 */
export const PATIENT_RETRY = {
  attempts: 5,
  delaysMs: [5_000, 15_000, 30_000, 60_000],
} satisfies RetryOptions;

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Un statut qui vaut la peine d'un nouvel essai. PUR. */
export const isRetryableStatus = (status: number): boolean => status === 429 || status >= 500;

export async function fetchRetry(
  url: string,
  init: RequestInit = {},
  opts: RetryOptions = {},
): Promise<Response> {
  const {
    attempts = 3,
    delaysMs = [2_000, 5_000],
    timeoutMs = 60_000,
    fetchImpl = fetch,
    sleep = wait,
    onRetry,
  } = opts;
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const last = attempt === attempts;
    try {
      const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
      if (last || !isRetryableStatus(res.status)) return res;
      lastError = new Error(`HTTP ${res.status}`);
    } catch (e) {
      if (last) throw e;
      lastError = e;
    }
    const reason =
      lastError instanceof Error
        ? ((lastError.cause as { code?: string } | undefined)?.code ?? lastError.message)
        : String(lastError);
    onRetry?.({ attempt, reason, url });
    await sleep(delaysMs[Math.min(attempt - 1, delaysMs.length - 1)] ?? 0);
  }
  // Inatteignable : le dernier essai rend ou jette.
  throw lastError;
}
