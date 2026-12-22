'use client';

import { useSectionJump } from './useSectionJump';

export interface HeroJump {
  /** Ancre de la fiche (`id` de la section) : l'id du héros, jamais localisé. */
  id: string;
  /** Nom DÉJÀ localisé. */
  name: string;
  iconSrc: string;
}

/** Rangée de portraits en tête d'un guide long : un clic mène à la fiche du héros. */
export function HeroJumpBar({ ariaLabel, heroes }: { ariaLabel: string; heroes: HeroJump[] }) {
  const jump = useSectionJump(heroes.map((h) => h.id));
  return (
    <nav aria-label={ariaLabel}>
      <ul className="m-0 flex list-none flex-wrap justify-center gap-1.5 p-0">
        {heroes.map((h) => (
          <li key={h.id}>
            <a
              href={`#section=${h.id}`}
              title={h.name}
              onClick={(e) => {
                e.preventDefault();
                jump(h.id);
              }}
              className="border-line-subtle bg-surface-raised/60 hover:border-line block rounded-lg border p-0.5 transition-colors"
            >
              <img
                src={h.iconSrc}
                alt={h.name}
                width={40}
                height={40}
                className="h-10 w-10 rounded-md object-contain"
              />
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
