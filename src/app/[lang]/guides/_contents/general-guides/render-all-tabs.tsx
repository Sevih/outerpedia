/**
 * Rendu d'une page de guide AVEC tous ses onglets : `SegmentedTabs` ne rend que
 * l'onglet actif, les autres panneaux (prop `tabs[].content`) ne passent donc
 * pas par `renderToStaticMarkup`. On les cherche dans l'arbre et on les rend un
 * par un, pour que parse-text (strict) tourne sur toute la page. Utilisé par
 * les tests des guides ; jamais importé par une page.
 */
import { isValidElement, type ReactNode } from 'react';
import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';

function tabContents(node: unknown, out: ReactNode[], seen = new Set<unknown>()): void {
  if (node === null || typeof node !== 'object' || seen.has(node)) return;
  seen.add(node);
  if (Array.isArray(node)) {
    for (const n of node) tabContents(n, out, seen);
    return;
  }
  if (!isValidElement(node)) return;
  const props = node.props as Record<string, unknown>;
  if (Array.isArray(props.tabs)) {
    for (const tab of props.tabs as { content?: ReactNode }[]) {
      out.push(tab.content);
      tabContents(tab.content, out, seen);
    }
  }
  for (const value of Object.values(props)) tabContents(value, out, seen);
}

/** Markup de la page suivi de celui de chaque panneau d'onglet. */
export function renderAllTabs(page: ReactNode): string {
  const contents: ReactNode[] = [];
  tabContents(page, contents);
  return [page, ...contents].map((n) => renderToStaticMarkup(<>{n}</>)).join('\n');
}

/**
 * Même rendu pour une page qui contient des composants asynchrones (Core
 * Fusion) : `renderToStaticMarkup` les refuse. Une erreur de rendu est rejetée.
 */
export async function renderAllTabsAsync(page: ReactNode): Promise<string> {
  const contents: ReactNode[] = [];
  tabContents(page, contents);
  const out: string[] = [];
  for (const node of [page, ...contents]) {
    const errors: unknown[] = [];
    const stream = await renderToReadableStream(<>{node}</>, {
      onError: (e: unknown) => void errors.push(e),
    });
    await stream.allReady;
    out.push(await new Response(stream).text());
    if (errors.length > 0) throw errors[0];
  }
  return out.join('\n');
}
