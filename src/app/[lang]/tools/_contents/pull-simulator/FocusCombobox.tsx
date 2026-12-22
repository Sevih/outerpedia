'use client';

import { useId, useState } from 'react';
import { CharacterPortrait } from '@/components/character/CharacterPortrait';
import { normalizeSearchText } from '@/lib/search-text';
import type { GachaChar } from './PullSimulatorBrowser';

/**
 * Choix d'un héros vedette : champ de recherche et liste (motif ARIA
 * « combobox »). Le focus reste dans le champ : flèches pour parcourir, Entrée
 * pour choisir, Échap pour fermer.
 */
export function FocusCombobox({
  options,
  displayName,
  label,
  placeholder,
  noResults,
  onPick,
}: {
  options: GachaChar[];
  displayName: (c: GachaChar) => string;
  label: string;
  placeholder: string;
  noResults: string;
  onPick: (id: string) => void;
}) {
  const listId = useId();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  /** Option visée au clavier ; -1 = aucune. */
  const [active, setActive] = useState(-1);

  const needle = normalizeSearchText(search);
  const shown = options.filter((c) => !needle || c.searchNames.some((n) => n.includes(needle)));
  const optionId = (i: number) => `${listId}-${i}`;

  const pick = (char: GachaChar) => {
    onPick(char.id);
    setSearch('');
    setOpen(false);
    setActive(-1);
  };
  const move = (to: number) => {
    setOpen(true);
    if (!shown.length) return;
    const next = (to + shown.length) % shown.length;
    setActive(next);
    document.getElementById(optionId(next))?.scrollIntoView({ block: 'nearest' });
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    // Entrée valide d'abord la composition d'un nom (jp, kr, zh).
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      move(open ? active + 1 : 0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      move(active <= 0 ? shown.length - 1 : active - 1);
    } else if (e.key === 'Enter' && open) {
      // Sans option visée, une recherche qui ne laisse qu'un héros le choisit.
      const char = shown[active] ?? (shown.length === 1 ? shown[0] : undefined);
      if (!char) return;
      e.preventDefault();
      pick(char);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      setOpen(false);
      setActive(-1);
    }
  };

  return (
    <div className="relative">
      <input
        type="text"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && shown[active] ? optionId(active) : undefined}
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          setActive(-1);
        }}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className="border-line-subtle bg-surface-sunken/70 text-content placeholder:text-content-subtle w-full rounded-lg border px-3 py-2 text-sm focus:border-red-500/40 focus:outline-none"
      />
      {open && (
        <div className="border-line-subtle bg-surface-overlay/95 absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border shadow-xl backdrop-blur-sm">
          {!shown.length && (
            <p role="status" className="text-content-muted px-3 py-2 text-sm">
              {noResults}
            </p>
          )}
          <div id={listId} role="listbox" aria-label={label}>
            {shown.map((char, i) => (
              <div
                key={char.id}
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                // Garde le focus dans le champ : un `blur` fermerait la liste
                // avant le clic.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(char)}
                className={`hover:bg-surface-raised/80 flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left transition ${
                  i === active ? 'bg-line' : ''
                }`}
              >
                <span className="w-8 shrink-0">
                  <CharacterPortrait
                    id={char.id}
                    name={char.name}
                    element={char.element}
                    classType={char.cls}
                    rarity={char.rarity}
                    size={32}
                    showName={false}
                  />
                </span>
                <span className="text-content text-sm">{displayName(char)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
