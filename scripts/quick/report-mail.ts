/**
 * report-mail — ouvre le mail du rapport mensuel dans Thunderbird, PDF joint.
 * Quick n'envoie RIEN : c'est une fenêtre de rédaction, à relire et à envoyer à
 * la main. Elle s'ouvre sur le poste où quick tourne.
 *
 * Le destinataire est dans `.env.local` (`QUICK_REPORT_TO`) ; absent, le champ
 * reste vide.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadEnvLocal } from '@datagen/lib/env';
import { childEnv, type Env } from './claude-draft';
import { findProgram, THUNDERBIRD } from './programs';
import { reportPath } from './report-pdf';
import { mailIssues, plainText } from './ui/monthly-report.mjs';

export interface Mail {
  to: string;
  subject: string;
  body: string;
  /** Le chemin absolu de la pièce jointe. */
  attachment: string;
}

/**
 * Les arguments de Thunderbird. `-compose` prend `clé=valeur,clé=valeur` : une
 * valeur entre apostrophes finirait à la première `',` de son texte, une valeur
 * SANS guillemets est décodée par `decodeURIComponent`. Tout part donc encodé,
 * apostrophes comprises : la ligne de commande n'a que de l'ASCII.
 */
export function composeArgs({ to, subject, body, attachment }: Mail): string[] {
  const fields = { to, subject, body, attachment: pathToFileURL(attachment).href, format: 'text' };
  const encode = (v: string) => encodeURIComponent(v).replace(/'/g, '%27');
  return [
    '-compose',
    Object.entries(fields)
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}=${encode(v)}`)
      .join(','),
  ];
}

/**
 * Lance Thunderbird, détaché : s'il était fermé, la commande EST la messagerie,
 * et ne doit pas s'arrêter avec la requête. Sans les secrets de `.env.local`.
 */
export const openThunderbird = (args: string[]): Promise<void> =>
  new Promise((done, fail) => {
    const child = spawn(findProgram(THUNDERBIRD), args, {
      detached: true,
      stdio: 'ignore',
      env: childEnv(process.env, Object.keys(loadEnvLocal())) as NodeJS.ProcessEnv,
    });
    child.on('error', fail);
    child.on('spawn', () => {
      child.unref();
      done();
    });
  });

/** `POST /api/monthly-report/mail` : le mail de la page et le PDF du mois de `to`. */
export async function openMail(
  raw: { to?: unknown; subject?: unknown; body?: unknown },
  {
    env = process.env,
    exists = existsSync,
    open = openThunderbird,
  }: { env?: Env; exists?: (path: string) => boolean; open?: typeof openThunderbird } = {},
): Promise<{ ok: boolean; log: string[] }> {
  const read = (v: unknown) => (typeof v === 'string' ? plainText(v).trim() : '');
  const [subject, body, month] = [read(raw.subject), read(raw.body), read(raw.to).slice(0, 7)];
  const no = (why: string) => ({ ok: false, log: [`mail : ${why}`] });
  if (!subject || !body) return no('objet ou texte vide');
  const { forbidden } = mailIssues(`${subject}\n${body}`);
  if (forbidden.length) return no(`à retirer d’abord : ${forbidden.join(', ')}`);
  const attachment = reportPath(month);
  if (!attachment || !exists(attachment)) return no('fais d’abord le PDF');
  const to = env.QUICK_REPORT_TO?.trim() ?? '';
  try {
    await open(composeArgs({ to, subject, body, attachment }));
  } catch (e: unknown) {
    return no(e instanceof Error ? e.message : String(e));
  }
  const log = ['mail ouvert dans Thunderbird, PDF joint : relis-le, puis envoie-le'];
  return { ok: true, log: to ? log : ['destinataire vide : QUICK_REPORT_TO absent', ...log] };
}
