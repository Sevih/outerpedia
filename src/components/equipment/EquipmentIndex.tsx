import Link from 'next/link';
import type { Lang } from '@/lib/i18n/config';
import { LANGUAGES } from '@/lib/i18n/config';
import { localePath } from '@/lib/navigation';

export interface EquipmentIndexGroup {
  label: string;
  items: { slug: string; name: string }[];
}

/**
 * Liens vers TOUTES les fiches d'équipement, repliés en bas de /equipment : les
 * onglets ne rendent que celui qui est ouvert, donc le HTML ne liait que les
 * armes et des fiches n'étaient liées nulle part. Noms seuls, le contenu des
 * onglets reste hors du HTML. Pas de préchargement : ouvrir le bloc en lancerait
 * des centaines.
 */
export function EquipmentIndex({
  lang,
  title,
  groups,
}: {
  lang: Lang;
  title: string;
  groups: EquipmentIndexGroup[];
}) {
  const { compare } = new Intl.Collator(LANGUAGES[lang].htmlLang, { numeric: true });
  return (
    <details className="border-line-subtle bg-surface-raised/40 group rounded-lg border">
      <summary className="text-content-muted hover:text-content flex cursor-pointer list-none items-center gap-2 p-3 text-sm [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="shrink-0 transition-transform group-open:rotate-180">
          ▾
        </span>
        {title}
      </summary>
      <div className="border-line-subtle space-y-4 border-t p-3">
        {groups.map((g) => (
          <section key={g.label}>
            <h2 className="text-content mb-1 text-sm font-semibold after:hidden">{g.label}</h2>
            <ul className="[&_a]:text-content-muted [&_a:hover]:text-content-strong grid grid-cols-1 gap-x-4 text-sm sm:grid-cols-2 lg:grid-cols-4 [&_a]:block [&_a]:py-1">
              {[...g.items]
                .sort((a, b) => compare(a.name, b.name))
                .map((i) => (
                  <li key={i.slug}>
                    <Link href={localePath(lang, `/equipment/${i.slug}`)} prefetch={false}>
                      {i.name}
                    </Link>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
    </details>
  );
}
