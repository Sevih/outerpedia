'use client';

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import type { Route } from 'next';
import type { SearchEntry, SearchKind } from '@/lib/search-index';
import { normalizeSearchText as norm } from '@/lib/search-text';

export interface SearchStrings {
  placeholder: string;
  noResults: string;
  loading: string;
  loadError: string;
  retry: string;
  pages: string;
  characters: string;
  guides: string;
}

/** Ordre des groupes dans les résultats (aligné sur l'ordre des libellés i18n). */
const KIND_ORDER: SearchKind[] = ['page', 'character', 'guide'];
/** Résultats affichés par groupe (au-delà, on tape plus précis). */
const PER_GROUP = 8;

// L'index ne change pas d'une ouverture à l'autre : on le mémorise au niveau
// module (par langue) et on dédoublonne les requêtes concurrentes.
const indexCache = new Map<string, SearchEntry[]>();
const inflight = new Map<string, Promise<SearchEntry[]>>();

async function loadIndex(lang: string): Promise<SearchEntry[]> {
  const cached = indexCache.get(lang);
  if (cached) return cached;
  let p = inflight.get(lang);
  if (!p) {
    p = fetch(`/api/search?lang=${lang}`)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<SearchEntry[]>;
      })
      .then((data) => {
        indexCache.set(lang, data);
        inflight.delete(lang);
        return data;
      })
      .catch((e) => {
        inflight.delete(lang);
        throw e;
      });
    inflight.set(lang, p);
  }
  return p;
}

/**
 * Palette de recherche globale (Ctrl+K) : charge l'index à la 1re ouverture,
 * filtre en accent-insensible, groupe par nature, navigation clavier complète
 * (↑↓ pour parcourir, Entrée pour ouvrir, Échap pour fermer).
 */
export function SearchModal({
  lang,
  strings,
  onClose,
}: {
  lang: string;
  strings: SearchStrings;
  onClose: () => void;
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  /** Index de recherche ; `null` tant qu'il n'est pas arrivé. */
  const [entries, setEntries] = useState<SearchEntry[] | null>(() => indexCache.get(lang) ?? null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  // Chargement de l'index (idempotent : cache module).
  useEffect(() => {
    let alive = true;
    loadIndex(lang)
      .then((data) => {
        if (alive) setEntries(data);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [lang, attempt]);
  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
    inputRef.current?.focus();
  };

  // Focus qui entre (le champ), boucle dans la palette, revient au déclencheur
  // à la fermeture ; Échap ferme d'où que vienne le focus (avant : seulement
  // depuis le champ).
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(dialogRef, { initial: inputRef, onEscape: onClose });

  // Verrou du scroll de fond.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const groups = useMemo(() => {
    const q = norm(query.trim());
    if (!q) return [] as { kind: SearchKind; items: SearchEntry[] }[];
    const toks = q.split(/\s+/);
    const match = (e: SearchEntry) => {
      // `terms` est pré-normalisé côté serveur et couvre le libellé AFFICHÉ plus
      // les noms des autres langues, les alias et le slug : sur zh/jp/kr, le nom
      // anglais reste tapable. Repli sur le seul libellé pour un index servi
      // AVANT l'ajout du champ (CDN : s-maxage 1 jour, SWR 1 semaine).
      const hay = e.terms ?? norm(e.label);
      return toks.every((tk) => hay.includes(tk));
    };
    const hits = (entries ?? []).filter(match);
    return KIND_ORDER.map((kind) => ({
      kind,
      items: hits.filter((e) => e.kind === kind).slice(0, PER_GROUP),
    })).filter((g) => g.items.length);
  }, [query, entries]);

  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const activeIndex = Math.min(active, flat.length - 1);
  const activeHref = flat[activeIndex]?.href;
  const listId = useId();
  const optionId = (i: number) => `${listId}-${i}`;
  const moveTo = (i: number) => {
    setActive(i);
    document.getElementById(optionId(i))?.scrollIntoView({ block: 'nearest' });
  };

  const go = (href: string) => {
    onClose();
    router.push(href as Route);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    // Entrée valide d'abord la composition d'un nom (jp, kr, zh). Échap : `useDialogFocus`.
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' && flat.length) {
      e.preventDefault();
      moveTo((activeIndex + 1) % flat.length);
    } else if (e.key === 'ArrowUp' && flat.length) {
      e.preventDefault();
      moveTo((activeIndex - 1 + flat.length) % flat.length);
    } else if (e.key === 'Enter' && activeHref) {
      e.preventDefault();
      go(activeHref);
    }
  };

  const KIND_LABEL: Record<SearchKind, string> = {
    page: strings.pages,
    character: strings.characters,
    equipment: strings.characters, // repli : l'équipement n'entre pas encore dans l'index
    guide: strings.guides,
  };

  // PORTAL vers `document.body` : le header porte `backdrop-blur`, et
  // `backdrop-filter` fait de lui le bloc conteneur des descendants `fixed`
  // (spec Filter Effects) — rendue dans le header, la palette « plein écran »
  // était confinée à sa bande, et le clic sous elle ne fermait pas.
  return createPortal(
    <div
      ref={dialogRef}
      className="fixed inset-0 z-9999 flex items-start justify-center px-4 pt-[12vh]"
      role="dialog"
      aria-modal="true"
      aria-label={strings.placeholder}
    >
      {/* Voile */}
      <button
        type="button"
        aria-hidden
        tabIndex={-1}
        className="bg-surface-sunken/70 absolute inset-0 cursor-default"
        onClick={onClose}
      />

      <div className="border-line bg-surface-raised relative z-10 flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border shadow-2xl">
        {/* Barre de saisie */}
        <div className="border-line-subtle flex items-center gap-2 border-b px-3.5 py-3">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            className="text-content-subtle shrink-0"
            aria-hidden
          >
            <circle cx="11" cy="11" r="7" stroke="currentColor" strokeWidth="2" />
            <path d="M20 20l-3.5-3.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder={strings.placeholder}
            aria-label={strings.placeholder}
            role="combobox"
            aria-expanded={flat.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeHref ? optionId(activeIndex) : undefined}
            className="text-content-strong placeholder:text-content-subtle min-w-0 flex-1 bg-transparent text-sm outline-none"
          />
          <kbd className="border-line text-content-subtle text-2xs hidden rounded border px-1.5 py-0.5 font-mono sm:inline-block">
            Esc
          </kbd>
        </div>

        {/* Résultats */}
        <div className="min-h-0 flex-1 overflow-y-auto py-1.5">
          {query.trim() && flat.length === 0 && (
            <div role="status" className="text-content-muted px-4 py-6 text-center text-sm">
              {entries ? strings.noResults : failed ? strings.loadError : strings.loading}
              {!entries && failed && (
                <button
                  type="button"
                  onClick={retry}
                  className="hover:text-content-strong ml-2 cursor-pointer underline"
                >
                  {strings.retry}
                </button>
              )}
            </div>
          )}
          <div id={listId} role="listbox" aria-label={strings.placeholder}>
            {groups.map((group) => (
              <div
                key={group.kind}
                role="group"
                aria-label={KIND_LABEL[group.kind]}
                className="py-1"
              >
                <div
                  aria-hidden
                  className="text-content-subtle text-3xs px-4 pb-1 font-semibold tracking-wide uppercase"
                >
                  {KIND_LABEL[group.kind]}
                </div>
                {group.items.map((entry) => {
                  const idx = flat.indexOf(entry);
                  const isActive = entry.href === activeHref;
                  return (
                    <div
                      key={`${entry.kind}:${entry.href}`}
                      id={optionId(idx)}
                      role="option"
                      aria-selected={isActive}
                      // Le focus reste dans le champ.
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseMove={() => setActive(idx)}
                      onClick={() => go(entry.href)}
                      className={`flex w-full cursor-pointer items-center gap-3 px-4 py-2 text-left text-sm transition-colors ${
                        isActive ? 'bg-surface-overlay text-content-strong' : 'text-content-muted'
                      }`}
                    >
                      {entry.icon ? (
                        <img
                          src={entry.icon}
                          alt=""
                          aria-hidden
                          className="bg-surface-overlay size-6 shrink-0 rounded object-contain"
                          width={24}
                          height={24}
                        />
                      ) : (
                        <span className="bg-surface-overlay size-6 shrink-0 rounded" aria-hidden />
                      )}
                      <span className="truncate">{entry.label}</span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
