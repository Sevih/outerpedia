'use client';

/**
 * Tables damage du client (~11 Mo de JSON, import dynamique — rien dans le
 * bundle initial du visiteur public, un seul chargement par session) +
 * resolvers LOCAUX du pont z → moteur (preset, gear, main de talisman) — le
 * même contrat que les resolvers node de fixtures.test.ts. Extrait du
 * composant principal (découpage du 25/08/2026 — déplacement mécanique ;
 * le paramètre `savedScnsLen` d'origine a disparu le 21/12 : en mode dev, les
 * tables se chargent toujours pour le banc).
 */
import { useEffect, useRef, useState } from 'react';
import { type DamageData } from '@/lib/damage/inputs';
import { ownStatsOf } from '@/lib/damage/scenario';
import { loadDamageTables } from '@/lib/data/damage-tables';
import type { DcTargetTables, Props } from './contracts';

export function useDamageTables({
  attackerId,
  devMode,
  chars,
  weapons,
  amulets,
  talismans,
  talismanMains,
  targets,
  rankOptions,
  geas,
  drawnBuffs,
}: Pick<Props, 'chars' | 'weapons' | 'amulets' | 'talismans' | 'talismanMains'> &
  Pick<DcTargetTables, 'targets' | 'rankOptions' | 'geas' | 'drawnBuffs'> & {
    attackerId: string | null;
    devMode: boolean;
  }) {
  const [dmgData, setDmgData] = useState<DamageData | null>(null);
  const [dmgErr, setDmgErr] = useState<string | null>(null);
  const dmgLoading = useRef(false);
  useEffect(() => {
    // Mode dev : le banc liste TOUJOURS les fixtures committées (et les
    // scénarios sauvegardés) — tables chargées même sans attaquant choisi.
    // Avant le 21/12, seuls les scénarios comptaient : sans attaquant, la
    // colonne « Calculé » des fixtures restait vide.
    if ((!attackerId && !devMode) || dmgData || dmgErr || dmgLoading.current) return;
    dmgLoading.current = true;
    void loadDamageTables()
      .then(setDmgData)
      .catch((e: unknown) => {
        dmgLoading.current = false;
        setDmgErr(e instanceof Error ? e.message : String(e));
      });
    // `devMode` dans les dépendances : `?dev=1` est lu dans un effet, après
    // le premier rendu — l'effet doit re-tirer à ce moment-là.
  }, [attackerId, dmgData, dmgErr, devMode]);

  // Cible preset → stats effectives au spawn — partagé entre le rapport
  // public et le harnais (même closure, mêmes stats que l'affichage).
  const resolvePresetLocal = (ti: string, si: number) => {
    const tg = targets.find((x) => x.id === ti);
    const sp = tg?.spawns[Math.min(si, (tg?.spawns.length ?? 1) - 1)];
    return tg && sp
      ? {
          element: tg.element,
          stats: { ...sp.stats, ...ownStatsOf(sp.own) },
          ...(sp.premium ? { premium: sp.premium } : {}),
          ...(tg.quirkBoss ? { quirkBoss: true as const } : {}),
          ...(sp.opts !== undefined ? { rankOptions: rankOptions[sp.opts] } : {}),
          ...(sp.ex ? { exBuffs: sp.ex } : {}),
          ...(tg.geas !== undefined ? { geas: geas[tg.geas] } : {}),
          ...(tg.drawn !== undefined
            ? { drawnBuffs: { max: tg.drawn, options: drawnBuffs.map((b) => b.id) } }
            : {}),
          mode: tg.modeSlug,
          // `id` = `${encounterId}:${bossId}` — même découpe que le resolver
          // node (preset-target.ts).
          monsterId: ti.slice(ti.lastIndexOf(':') + 1),
        }
      : undefined;
  };

  // Équipement (slug UI → groupes d'options uniques des tables damage) —
  // même contrat que le resolver node (preset-gear.ts) : les props portent la
  // jointure, la variante PAR CLASSE suit l'attaquant (Briareos/Gorgon).
  const resolveGearLocal = (kind: 'weapon' | 'amulet' | 'talisman', slug: string, aId: string) => {
    const g =
      kind === 'weapon'
        ? weapons.find((x) => x.slug === slug)
        : kind === 'amulet'
          ? amulets.find((x) => x.slug === slug)
          : talismans.find((x) => x.slug === slug);
    // La classe vient de l'ATTAQUANT DU SCÉNARIO (celui du z rejoué — pas
    // forcément la sélection courante) : variantes Briareos/Gorgon.
    const cls = chars.find((c) => c.id === aId)?.cls;
    const groups = (cls && g?.dmgGroupsByClass?.[cls]) || g?.dmgGroups;
    return groups?.length ? { groups } : undefined;
  };
  // Main de talisman (slug → buffId du buff d'équipe § 15) — même table que
  // les selects (props `talismanMains`, résolue par le wrapper depuis les
  // pools réels ; pendant node : resolveTalismanMainBuff, preset-gear.ts).
  const resolveTalisMainLocal = (slug: string) => {
    const hit = talismanMains.find((mn) => mn.key === slug);
    return hit ? { buffId: hit.buffId } : undefined;
  };

  return {
    dmgData,
    dmgErr,
    /** Efface l'échec : l'effet redemande les tables. */
    retryTables: () => setDmgErr(null),
    resolvePresetLocal,
    resolveGearLocal,
    resolveTalisMainLocal,
  };
}
