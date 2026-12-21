'use client';

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { useUrlFiltersReveal } from '@/hooks/useUrlFiltersReveal';
import { URL_FILTERED_CLASS } from '@/lib/url-filters-gate';
import { usePathname } from 'next/navigation';
import { MemoCharacterCard } from './MemoCharacterCard';
import { CharactersFiltersBar, type FiltersBarLabels } from './filters/CharactersFiltersBar';
import { CharactersFiltersSidebar } from './filters/CharactersFiltersSidebar';
import { CharactersFiltersDrawer, type DrawerLabels } from './filters/CharactersFiltersDrawer';
import {
  ActiveFiltersStrip,
  type ActiveChipItem,
  type StripLabels,
} from './filters/ActiveFiltersStrip';
import type { AdvancedPanelLabels, FilterOption } from './filters/AdvancedFiltersPanel';
import { ELEMENT_HEX, ROLE_HEX, RARITY_HEX, TONE } from './filters/FilterAtoms';
import { decodeFilters, encodeFilters, type FilterState } from './filters/filter-codec';
import { filterCharacterRows } from './filters/filter-rows';
import { shortShareUrl } from '@/lib/short-share';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard';
import { CLASS_ORDER, ELEMENT_ORDER, inOrder } from '@/lib/images';
import type { EffectGroup } from '@/lib/data/effect-filters';

/** Ligne allégée pour l'affichage + le filtrage. */
export interface CharacterRow {
  id: string;
  slug: string;
  /** Nom NU localisé — le titre est à part, cf. `prefix`. */
  name: string;
  /** Titre affiché au-dessus du nom (« Core Fusion », surnom). */
  prefix?: string | null;
  /** Nom court curé — le libellé sous la carte s'y rabat s'il déborde 2 lignes. */
  shortName?: string;
  /** Noms recherchables (toutes langues + id + slug), déjà normalisés. */
  searchNames: string[];
  element: string;
  class: string;
  /** Code de sous-classe du jeu (`bruiser`) — `null` si le perso n'en a pas. */
  subClass: string | null;
  /** Stat de base des dégâts (`atk` sauf texte de skill « … instead of Attack »). */
  scaling: 'atk' | 'hp' | 'def';
  rarity: number;
  chainType?: string;
  gift?: string;
  role?: string;
  isFusion: boolean;
  tags: string[];
  /** Clés d'effet CANONIQUES appliquées (repliées côté serveur) — filtres Effects. */
  buff?: string[];
  debuff?: string[];
  /** Mêmes clés canoniques ventilées par source de skill (s1/s2/ultimate/…). */
  effectsBySource?: Record<string, { buff: string[]; debuff: string[] }>;
  /** Stats données à toute l'équipe (bonus de transcendance) — filtre Bonus. */
  teamBonuses?: string[];
  /** Jour de sortie ISO (`2026-08-12`) — tri « Release ». */
  releaseDate?: string;
}

/** Clé de tri de la grille. `name` = l'ordre serveur (rareté puis A→Z). */
export type SortKey = 'name' | 'release';

export interface CharactersBrowserLabels {
  bar: FiltersBarLabels;
  panel: AdvancedPanelLabels;
  strip: StripLabels;
  drawer: DrawerLabels;
  sidebar: { advanced: string; reset: string };
  noMatch: string;
  reset: string;
  /** Maps valeur → libellé localisé (options des filtres). */
  options: {
    element: Record<string, string>;
    class: Record<string, string>;
    /** Code de sous-classe → nom du glossaire, dans la langue de la page. */
    subClass: Record<string, string>;
    role: Record<string, string>;
    chain: Record<string, string>;
    gift: Record<string, string>;
    tag: Record<string, string>;
  };
  /** Sous-classes présentes, dans l'ordre d'affichage (alphabétique du libellé). */
  subClassOrder: string[];
  /** Icônes des sous-classes (code → URL). */
  subClassIcons: Record<string, string>;
  /** Pilules « Damage scaling » présentes (ATK/HP/DEF, icône de stat), dans l'ordre. */
  scaling: FilterOption[];
  /** Icônes des tags (slug → URL). */
  tagIcons: Record<string, string>;
  /**
   * Valeurs des cases « Tags », dans l'ordre d'affichage — ordre canonique du
   * glossaire, familles comprises (cf. `tagGroups`).
   */
  tagOrder: string[];
  /**
   * Cases qui ne sont pas un tag mais une FAMILLE de tags : valeur → tags
   * qu'elle couvre (`limited` → festival/seasonal/collab). Cocher la famille
   * retient un perso qui porte N'IMPORTE LEQUEL de ses tags, y compris quand
   * la logique est en ET — trois bannières s'excluent, exiger les trois ne
   * rendrait jamais personne.
   */
  tagGroups: Record<string, string[]>;
  /** Données des filtres d'effets/bonus, construites côté serveur. */
  effects: {
    buff: EffectGroup[];
    debuff: EffectGroup[];
    sources: FilterOption[];
    teamBonus: FilterOption[];
  };
}

/** Options triées d'un champ, projetées en {value,label(,icon)}. */
function toOptions(
  values: string[],
  labelMap: Record<string, string>,
  icons?: Record<string, string>,
): FilterOption[] {
  return values.map((v) => ({ value: v, label: labelMap[v] ?? v, icon: icons?.[v] }));
}

export function CharactersBrowser({
  rows,
  labels,
}: {
  rows: CharacterRow[];
  labels: CharactersBrowserLabels;
}) {
  const pathname = usePathname();

  const [q, setQ] = useState('');
  const [element, setElement] = useState<string[]>([]);
  const [klass, setKlass] = useState<string[]>([]);
  const [subClass, setSubClass] = useState<string[]>([]);
  const [scaling, setScaling] = useState<string[]>([]);
  const [rarity, setRarity] = useState<number[]>([]);
  const [chain, setChain] = useState<string[]>([]);
  const [gift, setGift] = useState<string[]>([]);
  const [role, setRole] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [tagLogic, setTagLogic] = useState<'AND' | 'OR'>('OR');
  const [buffs, setBuffs] = useState<string[]>([]);
  const [debuffs, setDebuffs] = useState<string[]>([]);
  const [effectLogic, setEffectLogic] = useState<'AND' | 'OR'>('OR');
  const [sources, setSources] = useState<string[]>([]);
  const [showUnique, setShowUnique] = useState(false);
  const [teamBonuses, setTeamBonuses] = useState<string[]>([]);
  const [sort, setSort] = useState<SortKey>('name');
  /** Sens du tri par sortie — les plus récents d'abord par défaut. */
  const [releaseDesc, setReleaseDesc] = useState(true);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const { copy, copied } = useCopyToClipboard(1200);
  const hydrated = useRef(false);
  // Filtres de l'URL lus et rendus : la grille masquée (lien partagé) se montre.
  const [urlRead, setUrlRead] = useState(false);
  const lastUrl = useRef('');

  // ── Options distinctes (dérivées des lignes) ──
  const distinct = useCallback(
    (key: keyof CharacterRow) =>
      [...new Set(rows.map((r) => r[key]).filter(Boolean) as string[])].sort(),
    [rows],
  );
  // Éléments et classes : ordre du jeu, pas l'alphabet.
  const elements = useMemo(() => inOrder(distinct('element'), ELEMENT_ORDER), [distinct]);
  const classes = useMemo(() => inOrder(distinct('class'), CLASS_ORDER), [distinct]);
  const chains = useMemo(() => distinct('chainType'), [distinct]);
  const gifts = useMemo(() => distinct('gift'), [distinct]);
  const roles = useMemo(() => distinct('role'), [distinct]);
  const rarities = useMemo(
    () => [...new Set(rows.map((r) => r.rarity))].sort((a, b) => b - a),
    [rows],
  );
  // Ordonnées côté serveur (ordre canonique + familles) : le client ne
  // retrie pas des slugs dont il n'affiche que les libellés.
  const allTags = labels.tagOrder;

  // ── Bascule multi-sélection générique ──
  const toggle =
    <T,>(setter: React.Dispatch<React.SetStateAction<T[]>>) =>
    (value: T) =>
      setter((prev) => (prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value]));

  // ── Hydratation depuis l'URL (au montage) ──
  // `?z=` compact (codec — anciens liens inclus) d'abord ; à défaut, les params en
  // clair (`?el=fire&…`) écrits entre le portage de la page et le
  // retour au codec (21/07) — des liens de cette période circulent peut-être.
  useEffect(() => {
    if (hydrated.current) return;
    hydrated.current = true;
    const p = new URLSearchParams(window.location.search);
    const decoded = decodeFilters(p.get('z'));
    const list = (k: string) => (p.get(k) ? p.get(k)!.split(',').filter(Boolean) : []);
    setQ(decoded ? decoded.q : (p.get('q') ?? ''));
    setElement(decoded ? decoded.element : list('el'));
    setKlass(decoded ? decoded.klass : list('cl'));
    // Pas d'équivalent en clair : la sous-classe est postérieure aux params `?el=…`.
    setSubClass(decoded ? decoded.subClass : []);
    setScaling(decoded ? decoded.scaling : []);
    setRarity(
      decoded
        ? decoded.rarity
        : list('r')
            .map(Number)
            .filter((n) => !Number.isNaN(n)),
    );
    setChain(decoded ? decoded.chain : list('chain'));
    setGift(decoded ? decoded.gift : list('gift'));
    setRole(decoded ? decoded.role : list('role'));
    setTags(decoded ? decoded.tags : list('tags'));
    setTagLogic(decoded ? decoded.tagLogic : p.get('tl') === 'AND' ? 'AND' : 'OR');
    setBuffs(decoded ? decoded.buffs : list('b'));
    setDebuffs(decoded ? decoded.debuffs : list('d'));
    setEffectLogic(decoded ? decoded.effectLogic : p.get('el2') === 'AND' ? 'AND' : 'OR');
    setSources(decoded ? decoded.sources : list('src'));
    setShowUnique(decoded ? decoded.showUnique : p.get('uniq') === '1');
    setTeamBonuses(decoded ? decoded.teamBonuses : list('tb'));
    // Le tri voyage en clair, HORS du codec : `?z=` est un contrat public figé
    // un contrat public déjà en circulation : pas de champ pour un état d'affichage.
    const s = p.get('sort');
    setSort(s === 'release' || s === 'release-asc' ? 'release' : 'name');
    setReleaseDesc(s !== 'release-asc');
    setUrlRead(true);
  }, []);

  // ── Sync filtres → URL (débattu) ──
  // La barre d'adresse EST le lien de partage : un seul `?z=` compact (l'URL
  // reste courte quel que soit le nombre de facettes), format hérité (filter-codec).
  useEffect(() => {
    if (!hydrated.current) return;
    const z = encodeFilters({
      q,
      element,
      klass,
      subClass,
      scaling,
      rarity,
      chain,
      gift,
      role,
      tags,
      tagLogic,
      buffs,
      debuffs,
      effectLogic,
      sources,
      showUnique,
      teamBonuses,
    });
    const s = sort === 'release' ? (releaseDesc ? 'release' : 'release-asc') : '';
    const qs = [z && `z=${z}`, s && `sort=${s}`].filter(Boolean).join('&');
    const url = qs ? `${pathname}?${qs}` : pathname;
    const handle = setTimeout(() => {
      if (lastUrl.current === url) return;
      lastUrl.current = url;
      // replaceState ne met à jour QUE la barre d'adresse — pas de fetch RSC,
      // pas de re-rendu (`router.replace` en déclenchait un par frappe, débattue
      // ou non). Même geste que le tier-list-maker.
      window.history.replaceState(window.history.state, '', url);
    }, 150);
    return () => clearTimeout(handle);
  }, [
    q,
    element,
    klass,
    subClass,
    scaling,
    rarity,
    chain,
    gift,
    role,
    tags,
    tagLogic,
    buffs,
    debuffs,
    effectLogic,
    sources,
    showUnique,
    teamBonuses,
    sort,
    releaseDesc,
    pathname,
  ]);

  // ── Filtrage ── (fonction pure, cf. `filters/filter-rows.ts`)
  // La LISTE suit l'état en différé (recherche, facettes, tri) : un clic met le
  // filtre à jour tout de suite, la grille suit dans un rendu interruptible
  // (diagnostic perf du 17/12, point 7 : INP autour de 200 ms, 120 ms par
  // frappe dans la recherche au banc).
  const filterState = useMemo<FilterState>(
    () => ({
      q,
      element,
      klass,
      subClass,
      scaling,
      rarity,
      chain,
      gift,
      role,
      tags,
      tagLogic,
      buffs,
      debuffs,
      effectLogic,
      sources,
      showUnique,
      teamBonuses,
    }),
    [
      q,
      element,
      klass,
      subClass,
      scaling,
      rarity,
      chain,
      gift,
      role,
      tags,
      tagLogic,
      buffs,
      debuffs,
      effectLogic,
      sources,
      showUnique,
      teamBonuses,
    ],
  );
  const listView = useMemo(
    () => ({ filterState, sort, releaseDesc }),
    [filterState, sort, releaseDesc],
  );
  const shownView = useDeferredValue(listView);
  // Lien partagé : la grille masquée se montre une fois la liste rattrapée.
  useUrlFiltersReveal(urlRead && shownView === listView);

  const filtered = useMemo(
    () => filterCharacterRows(rows, shownView.filterState, labels.tagGroups),
    [rows, shownView.filterState, labels.tagGroups],
  );

  // ── Tri ──
  // `rows` arrive DÉJÀ trié par le serveur (rareté décroissante puis A→Z) : le
  // tri par sortie n'a qu'à réordonner par date, le tri natif étant stable il
  // conserve cet ordre serveur pour les ex æquo — et ils sont nombreux (46
  // persos partagent la date du lancement global).
  const shown = useMemo(() => {
    if (shownView.sort !== 'release') return filtered;
    const dir = shownView.releaseDesc ? -1 : 1;
    return [...filtered].sort(
      (a, b) => dir * (a.releaseDate ?? '').localeCompare(b.releaseDate ?? ''),
    );
  }, [filtered, shownView.sort, shownView.releaseDesc]);

  /** Re-cliquer le tri actif inverse son sens (rien à inverser sur `name`). */
  const changeSort = (key: SortKey) => {
    if (key === sort && key === 'release') setReleaseDesc((v) => !v);
    else setSort(key);
  };

  // ── Reset / partage ──
  const resetAll = () => {
    setQ('');
    setElement([]);
    setKlass([]);
    setSubClass([]);
    setScaling([]);
    setRarity([]);
    setChain([]);
    setGift([]);
    setRole([]);
    setTags([]);
    setTagLogic('OR');
    setBuffs([]);
    setDebuffs([]);
    setEffectLogic('OR');
    setSources([]);
    setShowUnique(false);
    setTeamBonuses([]);
  };
  const copyShareUrl = () => {
    if (typeof window === 'undefined') return;
    // Lien court `/s/<id>` si le serveur répond, URL courante sinon.
    void shortShareUrl().then(copy);
  };

  // ── Chips actifs ──
  const chips: ActiveChipItem[] = useMemo(() => {
    const out: ActiveChipItem[] = [];
    if (q.trim())
      out.push({ key: 'q', label: `"${q.trim()}"`, color: TONE.cyan, onRemove: () => setQ('') });
    for (const el of element)
      out.push({
        key: `el-${el}`,
        label: labels.options.element[el] ?? el,
        color: ELEMENT_HEX[el] ?? TONE.cyan,
        onRemove: () => setElement((p) => p.filter((v) => v !== el)),
      });
    for (const cl of klass)
      out.push({
        key: `cl-${cl}`,
        label: labels.options.class[cl] ?? cl,
        color: TONE.cyan,
        onRemove: () => setKlass((p) => p.filter((v) => v !== cl)),
      });
    for (const sc of subClass)
      out.push({
        key: `sc-${sc}`,
        label: labels.options.subClass[sc] ?? sc,
        color: TONE.cyan,
        onRemove: () => setSubClass((p) => p.filter((v) => v !== sc)),
      });
    const dsL = new Map(labels.scaling.map((o) => [o.value, o.label] as const));
    for (const ds of scaling)
      out.push({
        key: `ds-${ds}`,
        label: dsL.get(ds) ?? ds,
        color: TONE.cyan,
        onRemove: () => setScaling((p) => p.filter((v) => v !== ds)),
      });
    for (const r of rarity)
      out.push({
        key: `r-${r}`,
        label: `${r}★`,
        color: RARITY_HEX[r] ?? TONE.cyan,
        onRemove: () => setRarity((p) => p.filter((v) => v !== r)),
      });
    for (const c of chain)
      out.push({
        key: `ch-${c}`,
        label: labels.options.chain[c] ?? c,
        color: TONE.cyan,
        onRemove: () => setChain((p) => p.filter((v) => v !== c)),
      });
    for (const ro of role)
      out.push({
        key: `ro-${ro}`,
        label: labels.options.role[ro] ?? ro,
        color: ROLE_HEX[ro] ?? TONE.cyan,
        onRemove: () => setRole((p) => p.filter((v) => v !== ro)),
      });
    for (const g of gift)
      out.push({
        key: `g-${g}`,
        label: labels.options.gift[g] ?? g,
        color: TONE.amber,
        onRemove: () => setGift((p) => p.filter((v) => v !== g)),
      });
    for (const tk of tags)
      out.push({
        key: `t-${tk}`,
        label: labels.options.tag[tk] ?? tk,
        color: TONE.indigo,
        onRemove: () => setTags((p) => p.filter((v) => v !== tk)),
      });
    // Libellés des effets/sources/bonus (buff et debuff séparés : une même clé,
    // ex. `BT_STAT|ST_ATK`, existe des deux côtés avec un libellé différent).
    const flat = (gs: EffectGroup[]) =>
      new Map(gs.flatMap((g) => g.effects.map((e) => [e.key, e.label] as const)));
    const buffL = flat(labels.effects.buff);
    const debuffL = flat(labels.effects.debuff);
    const srcL = new Map(labels.effects.sources.map((o) => [o.value, o.label] as const));
    const tbL = new Map(labels.effects.teamBonus.map((o) => [o.value, o.label] as const));
    for (const b of buffs)
      out.push({
        key: `b-${b}`,
        label: buffL.get(b) ?? b,
        color: TONE.cyan,
        onRemove: () => setBuffs((p) => p.filter((v) => v !== b)),
      });
    for (const d of debuffs)
      out.push({
        key: `d-${d}`,
        label: debuffL.get(d) ?? d,
        color: TONE.rose,
        onRemove: () => setDebuffs((p) => p.filter((v) => v !== d)),
      });
    for (const s of sources)
      out.push({
        key: `src-${s}`,
        label: srcL.get(s) ?? s,
        color: TONE.cyan,
        onRemove: () => setSources((p) => p.filter((v) => v !== s)),
      });
    for (const tb of teamBonuses)
      out.push({
        key: `tb-${tb}`,
        label: tbL.get(tb) ?? tb,
        color: TONE.emerald,
        onRemove: () => setTeamBonuses((p) => p.filter((v) => v !== tb)),
      });
    return out;
  }, [
    q,
    element,
    klass,
    subClass,
    scaling,
    rarity,
    chain,
    role,
    gift,
    tags,
    buffs,
    debuffs,
    sources,
    teamBonuses,
    labels,
  ]);

  const advancedCount =
    subClass.length +
    scaling.length +
    chain.length +
    role.length +
    gift.length +
    tags.length +
    buffs.length +
    debuffs.length +
    sources.length +
    teamBonuses.length +
    (showUnique ? 1 : 0);

  const panelProps = {
    labels: labels.panel,
    subClasses: toOptions(labels.subClassOrder, labels.options.subClass, labels.subClassIcons),
    subClassFilter: subClass,
    onToggleSubClass: toggle(setSubClass),
    scalingOptions: labels.scaling,
    scalingFilter: scaling,
    onToggleScaling: toggle(setScaling),
    chains: toOptions(chains, labels.options.chain),
    chainFilter: chain,
    onToggleChain: toggle(setChain),
    roles: toOptions(roles, labels.options.role),
    roleFilter: role,
    onToggleRole: toggle(setRole),
    gifts: toOptions(gifts, labels.options.gift),
    giftFilter: gift,
    onToggleGift: toggle(setGift),
    tags: toOptions(allTags, labels.options.tag, labels.tagIcons),
    tagFilter: tags,
    onToggleTag: toggle(setTags),
    tagLogic,
    onTagLogicChange: setTagLogic,
    // Effects
    buffGroups: labels.effects.buff,
    debuffGroups: labels.effects.debuff,
    selectedBuffs: buffs,
    onToggleBuff: toggle(setBuffs),
    selectedDebuffs: debuffs,
    onToggleDebuff: toggle(setDebuffs),
    effectLogic,
    onEffectLogicChange: setEffectLogic,
    sources: labels.effects.sources,
    sourceFilter: sources,
    onToggleSource: toggle(setSources),
    showUnique,
    onToggleShowUnique: () => setShowUnique((v) => !v),
    // Team Bonus
    teamBonusOptions: labels.effects.teamBonus,
    teamBonusFilter: teamBonuses,
    onToggleTeamBonus: toggle(setTeamBonuses),
  };

  return (
    <div className="space-y-3 px-2 md:px-4">
      <CharactersFiltersBar
        query={q}
        onQueryChange={setQ}
        elements={elements}
        elementFilter={element}
        onToggleElement={toggle(setElement)}
        classes={classes}
        classFilter={klass}
        onToggleClass={toggle(setKlass)}
        rarities={rarities}
        rarityFilter={rarity}
        onToggleRarity={toggle(setRarity)}
        labels={labels.bar}
        advancedCount={advancedCount}
        onOpenAdvanced={() => setDrawerOpen(true)}
        advancedOpen={drawerOpen}
      />

      <div className="flex gap-4">
        <CharactersFiltersSidebar
          advancedLabel={labels.sidebar.advanced}
          resetLabel={labels.sidebar.reset}
          onResetAll={resetAll}
          {...panelProps}
        />

        {/* Bandeau et grille : masqués tant que les filtres d'un lien partagé
            ne sont pas appliqués. */}
        <div className={`min-w-0 flex-1 space-y-3 ${URL_FILTERED_CLASS}`}>
          <ActiveFiltersStrip
            items={chips}
            matchCount={filtered.length}
            labels={labels.strip}
            onResetAll={resetAll}
            onCopyShareUrl={copyShareUrl}
            copied={copied}
            sort={sort}
            releaseDesc={releaseDesc}
            onSortChange={changeSort}
          />

          {filtered.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <p className="text-content-muted text-sm">{labels.noMatch}</p>
              <button
                type="button"
                onClick={resetAll}
                className="border-line-subtle bg-surface-raised text-content-muted hover:border-line hover:text-content-strong rounded-md border px-3 py-1.5 text-xs transition"
              >
                {labels.reset}
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap justify-center gap-4 lg:gap-6">
              {shown.map((row, i) => (
                <MemoCharacterCard
                  key={row.id}
                  starAriaLabel={labels.bar.starAria}
                  id={row.id}
                  name={row.name}
                  prefix={row.prefix}
                  shortName={row.shortName}
                  element={row.element}
                  classType={row.class}
                  rarity={row.rarity}
                  tags={row.tags}
                  href={`/characters/${row.slug}`}
                  priority={i <= 5}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <CharactersFiltersDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onResetAll={resetAll}
        matchCount={filtered.length}
        totalCount={rows.length}
        drawerLabels={labels.drawer}
        {...panelProps}
      />
    </div>
  );
}
