/**
 * quick/promote-output — la sortie de `pnpm datagen:promote` à blanc, relue : ce
 * que la promotion ferait, fichier par fichier. Deux lecteurs : la revue de la
 * section « Patch » (`patch.ts`) et l'annonce du tableau de bord
 * (`actions/proposal.ts`). À part, parce que `patch.ts` importe `actions`.
 */

/** Un fichier que la promotion ne laisserait pas tel quel. */
export interface ReviewFile {
  /** Relatif à `data/generated/`. */
  file: string;
  /** `retained` : différent mais RETENU, non promu (réf de perso non intégré). */
  status: 'new' | 'changed' | 'retained';
  /** Entités ajoutées, modifiées, retirées — zéro pour un fichier nouveau ou retenu. */
  added: number;
  changed: number;
  removed: number;
  /** La cible d'Extraction dont c'est le fichier ; `null` : aucune ne le montre. */
  target: string | null;
  /**
   * `monsters.json` : combien des entités ajoutées ou modifiées sont HORS du
   * périmètre du site — Extraction › Monstres ne les compte pas. Absent si
   * le périmètre n'est pas calculable.
   */
  offSite?: number;
  /** Ce que la ligne dit de plus : entités retenues, « reformatage seul », la raison d'un fichier retenu. */
  note?: string;
  /** La ligne de `promote.ts`, sans le nom du fichier : les clés ajoutées et retirées y sont. */
  raw: string;
}

/**
 * La revue d'un dry-run. `promote.ts` ne nomme que les fichiers DIFFÉRENTS :
 * les identiques n'ont que leur compte.
 */
export interface PromoteReview {
  /**
   * La sortie a été reconnue : la ligne de bilan y est, et autant de fichiers
   * lus qu'elle en annonce. Faux : la page s'en tient à la sortie brute.
   */
  ok: boolean;
  identical: number;
  files: ReviewFile[];
  /** Les persos non intégrés écartés : ils ne partent jamais. */
  stripped: string[];
  /** Les fichiers validés sans équivalent extrait, à trancher. */
  orphans: string[];
}

// Les lignes de `promote()` (datagen/promote.ts), dont la sortie est le contrat
// de la CLI : le bilan, un fichier (`  <rel calé à 34> <label>`), un validé
// sans équivalent, les persos écartés.
const SUMMARY = /^promotion extrait → validé : (\d+) identique\(s\), (\d+) différent\(s\)$/;
const ORPHAN = /^ {2}⚠ (\S+) — validé sans équivalent extrait/;
const STRIPPED = /^ {2}⛔ perso\(s\) non intégré\(s\), jamais promu\(s\) : (.+?) — /;
const FILE =
  /^ {2}(\S+) +((?:NOUVEAU fichier|⛔ RETENU|[+~−]\d|reformatage seul|contenu modifié).*)$/;

/** Le label d'un fichier (`entityDiff` et ses notes, séparés par « · ») en comptes. */
function parseLabel(file: string, raw: string): Omit<ReviewFile, 'target'> {
  const counts = { added: 0, changed: 0, removed: 0 };
  if (raw.startsWith('⛔ RETENU'))
    return {
      file,
      status: 'retained',
      ...counts,
      note: raw.split(' — ').slice(1).join(' — '),
      raw,
    };
  let status: ReviewFile['status'] = 'changed';
  const notes: string[] = [];
  for (const part of raw.split(' · ')) {
    const count = /^([+~−])(\d+)(?: \(.*\))?$/.exec(part);
    if (count)
      counts[count[1] === '+' ? 'added' : count[1] === '~' ? 'changed' : 'removed'] = Number(
        count[2],
      );
    else if (part === 'NOUVEAU fichier') status = 'new';
    else notes.push(part);
  }
  return { file, status, ...counts, ...(notes.length ? { note: notes.join(' · ') } : {}), raw };
}

/** La sortie de `pnpm datagen:promote`, relue : sans cible ni périmètre du site. */
export function parsePromoteOutput(out: string): Omit<PromoteReview, 'files'> & {
  files: Array<Omit<ReviewFile, 'target'>>;
} {
  let identical = 0;
  let announced: number | null = null;
  const files: Array<Omit<ReviewFile, 'target'>> = [];
  const stripped: string[] = [];
  const orphans: string[] = [];
  for (const line of out.split('\n').map((l) => l.trimEnd())) {
    const summary = SUMMARY.exec(line);
    if (summary) {
      identical = Number(summary[1]);
      announced = Number(summary[2]);
      continue;
    }
    const orphan = ORPHAN.exec(line);
    if (orphan) {
      orphans.push(orphan[1]);
      continue;
    }
    const gone = STRIPPED.exec(line);
    if (gone) {
      stripped.push(...gone[1].split(', '));
      continue;
    }
    const file = FILE.exec(line);
    if (file) files.push(parseLabel(file[1], file[2]));
  }
  return { ok: announced === files.length, identical, files, stripped, orphans };
}
