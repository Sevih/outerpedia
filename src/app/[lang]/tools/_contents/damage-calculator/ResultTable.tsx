'use client';

/**
 * Table RÉSULTAT du calculateur : une ligne par skill offensif (sous-lignes
 * de burst B1..B3), trois colonnes de branches, DoT en pied de table — plus,
 * en devMode, les coches de branches observables, la saisie « en jeu » (obs),
 * le Δ et le « + » de capture. Extrait du composant principal (découpage
 * du 25/08/2026 — JSX déplacé tel quel ; l'état, `saveCell` et le
 * rapport restent au parent).
 */
import { Fragment } from 'react';
import {
  distinctDots,
  dotKey,
  type DamageData,
  type DamageReportResult,
} from '@/lib/damage/inputs';
import type { DamageBranch } from '@/lib/damage/harness';
import type { Lang } from '@/lib/i18n/config';
import type { DcChar, DcEffectRef, DcSkillRow, Props } from './contracts';
import { DEFAULT_TOLERANCE } from './stores';
import { EffectRefTag, Eyebrow, slotLabel, vars } from './ui';
import { SkillIconTip } from './SkillTip';

/**
 * Lignes d'effet (perte de PV, détonation) d'un rapport, dédoublonnées par
 * slot : une ligne par `key` et par slot, étiquetée « S1 » quand l'état de
 * base la pose, « S1 · Burst » quand seuls les états burst la posent (tous
 * les paliers), « S1 · Burst 2/3 » quand une partie seulement (demande de
 * sevih du 21/12 : rien ne disait que la ligne à 5 % d'Aisla vient du Burst).
 */
export function mergeByBurst<T>(
  slots: DamageReportResult['slots'],
  burstLabel: string,
  pick: (sr: DamageReportResult['slots'][number]) => { key: string; item: T }[],
): { slot: string; item: T }[] {
  const groups = new Map<string, { slot: string; item: T; base: boolean; bursts: Set<number> }>();
  const slotBursts = new Map<string, Set<number>>();
  for (const sr of slots) {
    if (sr.burst !== undefined) {
      const all = slotBursts.get(sr.slot) ?? new Set<number>();
      all.add(sr.burst);
      slotBursts.set(sr.slot, all);
    }
    for (const { key, item } of pick(sr)) {
      const k = `${sr.slot}|${key}`;
      const g = groups.get(k) ?? { slot: sr.slot, item, base: false, bursts: new Set<number>() };
      if (sr.burst === undefined) g.base = true;
      else g.bursts.add(sr.burst);
      groups.set(k, g);
    }
  }
  return [...groups.values()].map((g) => {
    if (g.base || !g.bursts.size) return { slot: g.slot, item: g.item };
    const all = slotBursts.get(g.slot)?.size ?? 0;
    const lv = [...g.bursts].sort((a, b) => a - b);
    const tag = lv.length === all ? burstLabel : `${burstLabel} ${lv.join('/')}`;
    return { slot: `${g.slot} · ${tag}`, item: g.item };
  });
}

/** Rang d'une étiquette de skill : S1, S2, S3, puis le Dual Attack. */
const slotRank = (label: string): number =>
  label.startsWith('DA') ? 9 : Number(label.slice(1, 2)) || 0;

/**
 * Skills qui posent chaque ligne DoT DISTINCTE (clé `dotKey`) : « S2 », « S2 ·
 * Burst » (rangés avec leur skill, comme `mergeByBurst`), triés par slot. Une pose sous condition (case « la cible porte … ») ajoute son skill à
 * la ligne qu'elle rejoint sans en changer le nombre (Sigma : « S2, S3 »,
 * demande de sevih du 21/12 : « aucune ref à S2 ou S3 »). « ×N » : poses du
 * même effet par lancer, chacune avec son jet (sevih, 21/12 : « ajoute le ×2
 * ×3 »).
 */
export function dotSources(
  slots: DamageReportResult['slots'],
  burstLabel: string,
): Map<string, string[]> {
  const out = new Map<string, string[]>();
  // Le nombre de poses par lancer entre dans la clé : un skill qui pose ×2 en
  // base et ×3 en Burst garde deux étiquettes (« S1 ×2, S1 · Burst 2/3 ×3 »).
  const lines = mergeByBurst(slots, burstLabel, (sr) =>
    (sr.dots ?? []).map((d) => ({
      key: `${dotKey(d)}|${d.poses ?? 1}`,
      item: { key: dotKey(d), poses: d.poses ?? 1 },
    })),
  );
  for (const { slot, item } of lines) {
    const label = item.poses > 1 ? `${slot} ×${item.poses}` : slot;
    out.set(item.key, [...(out.get(item.key) ?? []), label]);
  }
  // Le rapport range les états Burst après S3 : on retrie par slot (R-284),
  // « S1 · Burst, S2, S3 », le Dual Attack en dernier ; tri stable, la base
  // avant ses Bursts.
  for (const [k, v] of out)
    out.set(
      k,
      [...v].sort((a, b) => slotRank(a) - slotRank(b)),
    );
  return out;
}

export function ResultTable({
  attacker,
  kit,
  supportSkills,
  report,
  skillLvls,
  lang,
  devMode,
  branchOn,
  setBranchOn,
  obs,
  setObs,
  saveCell,
  effectRefs,
  dmgData,
  dmgErr,
  onRetryTables,
  missingTarget,
  statLabelOf,
  labels: L,
}: {
  attacker: DcChar | undefined;
  kit: DcSkillRow[];
  /** Skills de soutien du kit (note sous la table — pas de ligne). */
  supportSkills: DcSkillRow[];
  report: DamageReportResult | null;
  skillLvls: Record<string, number>;
  lang: Lang;
  devMode: boolean;
  branchOn: Record<DamageBranch, boolean>;
  setBranchOn: (
    next:
      | Record<DamageBranch, boolean>
      | ((prev: Record<DamageBranch, boolean>) => Record<DamageBranch, boolean>),
  ) => void;
  /** Saisies « en jeu » par ligne (clé `slot|branch`, la même que flattenReport). */
  obs: Record<string, string>;
  setObs: (
    next: Record<string, string> | ((prev: Record<string, string>) => Record<string, string>),
  ) => void;
  saveCell: (slot: string, branch: DamageBranch, real: number) => void;
  effectRefs: Record<string, DcEffectRef>;
  dmgData: DamageData | null;
  dmgErr: string | null;
  onRetryTables: () => void;
  /** Pourquoi il n'y a pas de cible (le rapport reste vide sinon sans un mot). */
  missingTarget: 'element' | 'target' | 'loading' | 'failed' | null;
  /** Libellé d'une stat `ST_*` (DoT sans tick faute de sa stat). */
  statLabelOf: (st: string) => string;
  labels: Props['labels'];
}) {
  return (
    <>
      <div className="flex items-center gap-2">
        <Eyebrow>{L.panels.result}</Eyebrow>
        <span className="text-content-subtle text-2xs font-mono">{L.report.branchesNote}</span>
      </div>

      {attacker && !dmgData && (
        <p
          role="status"
          className={`text-3xs text-center ${dmgErr ? 'text-danger' : 'text-content-subtle'}`}
        >
          {dmgErr ? L.report.tablesError : L.report.loading}
          {dmgErr && (
            <button
              type="button"
              onClick={onRetryTables}
              className="hover:text-content ml-2 cursor-pointer underline"
            >
              {L.target.loadRetry}
            </button>
          )}
        </p>
      )}

      {attacker && missingTarget && (
        <p
          className={`text-3xs text-center ${
            missingTarget === 'loading' ? 'text-content-subtle' : 'text-warn'
          }`}
        >
          {
            {
              element: L.report.needElement,
              target: L.report.needTarget,
              loading: L.target.loading,
              failed: L.target.loadError,
            }[missingTarget]
          }
        </p>
      )}

      {!attacker ? (
        <div className="border-line-subtle bg-surface-raised/40 text-content-subtle rounded-xl border px-4 py-10 text-center text-sm">
          {L.report.empty}
        </div>
      ) : (
        <>
          {/* Table COMPACTE (Sevih 27/07/2026) : une ligne par skill
                  offensif, trois colonnes de branches — rien de plus. */}
          <div className="border-line bg-surface-raised/60 overflow-hidden rounded-xl border">
            <div className="bg-line-subtle grid grid-cols-[auto_1fr_1fr_1fr] gap-px">
              <div className="bg-surface-sunken/60 px-3 py-2" />
              {(
                [
                  { br: 'normal', label: L.report.normal },
                  { br: 'critical', label: L.report.critical },
                  { br: 'miss', label: L.report.miss },
                ] as const
              ).map(({ br, label }) => (
                <div
                  key={br}
                  className={`bg-surface-sunken/60 flex items-center justify-center gap-1.5 px-2 py-2 text-center font-mono text-[9px] tracking-wide uppercase ${
                    br === 'critical' ? 'text-warn' : 'text-content-subtle'
                  }`}
                >
                  {/* Harnais : la coche décide quelles colonnes prennent
                          une saisie « en jeu » et partent dans la capture ;
                          MISS cochée force sa branche (buff de miss chance). */}
                  {devMode && (
                    <input
                      type="checkbox"
                      checked={branchOn[br]}
                      onChange={() => setBranchOn((p) => ({ ...p, [br]: !p[br] }))}
                      className="accent-accent h-3 w-3 cursor-pointer"
                    />
                  )}
                  {label}
                </div>
              ))}
              {kit.flatMap((sk) => {
                // Une ligne par SlotReport du moteur — le slot du skill
                // BURSTABLE (`burstAP` : S1 chez Caren/Valentine, S2
                // chez la plupart) déplie ses états burst en sous-lignes
                // B1..B3.
                // Un slot offensif que le moteur v1 ne calcule pas garde
                // sa ligne à « — » ; un soutien sans burst n'a pas de
                // ligne (note sous la table).
                const slotReports = report?.slots.filter((s) => s.slot === sk.slot) ?? [];
                const rows = slotReports.length ? slotReports : sk.offensive ? [null] : [];
                return rows.map((sr, ri) => (
                  <Fragment key={`${sk.slot}:${sr?.burst ?? `p${ri}`}`}>
                    <div
                      className="bg-surface-raised/80 flex items-center gap-2 px-3 py-1.5"
                      title={sk.slot === 'DA' ? L.skills.dualAttack : sk.name}
                    >
                      {/* La ligne Bn cumule les descs B1..Bn (en jeu le
                              burst n inclut les effets des paliers précédents) ;
                              la ligne de base n'en montre aucune. */}
                      <SkillIconTip
                        row={sk}
                        lvl={skillLvls[sk.slot] ?? sk.maxLevel}
                        lang={lang}
                        burstMax={sr?.burst ?? 0}
                      >
                        {sk.iconSrc ? (
                          <img
                            src={sk.iconSrc}
                            alt=""
                            aria-hidden
                            width={28}
                            height={28}
                            className="block h-7 w-7 rounded-md"
                            loading="lazy"
                          />
                        ) : (
                          <span className="border-line-subtle bg-surface-sunken/70 block h-7 w-7 rounded-md border" />
                        )}
                      </SkillIconTip>
                      <span className="text-content-subtle text-2xs font-mono font-bold">
                        {slotLabel(sk.slot, L)}
                        {sr?.burst !== undefined && <span className="text-warn"> B{sr.burst}</span>}
                      </span>
                    </div>
                    {(['normal', 'critical', 'miss'] as const).map((br) => {
                      const states = sr?.report.states ?? [];
                      // Slot présent mais chaîne de hits IRRÉSOLUE
                      // (§ 12.4) : placeholder « pas encore supporté »
                      // — et la saisie « en jeu » reste possible, la
                      // valeur attendra le moteur (Sevih 06/08/2026).
                      const unsupported =
                        sr !== null && sr.hitsUnresolved === true && states.length === 0;
                      const branch = states[0]?.branches.find((b) => b.branch === br);
                      // Plusieurs états : la cellule montre le PREMIER — la
                      // variante dont le buff est actif pour ce lancer, la
                      // base sinon (avec ou sans sa suite additionnelle selon
                      // sa condition), ou la chaîne de base en repli —,
                      // le tooltip les autres : clé, trigger, condition
                      // (buffs qui choisissent l'index ou enchaînent la
                      // suite, ✓ comptée), total, et les chaînes jouées.
                      const detail =
                        states.length > 1
                          ? states
                              .map((st) => {
                                const total =
                                  st.branches
                                    .find((b) => b.branch === br)
                                    ?.totalDamage.toLocaleString() ?? '—';
                                const v = st.variant;
                                if (!v) return `${st.chain}: ${total}`;
                                const gate = v.gate ? ` · ${v.gate.buffIds.join(', ')}` : '';
                                const add = v.additive
                                  ? ` + ${v.additive.buffIds.join(', ')}${v.additive.counted ? ' ✓' : ''}`
                                  : '';
                                const chains = st.chains?.length
                                  ? ` (${st.chains.join(', ')})`
                                  : '';
                                return `${v.key} [${v.trigger}]${gate}${add}: ${total}${chains}`;
                              })
                              .join('\n')
                          : undefined;
                      // Harnais : clé de saisie « en jeu » — la MÊME que
                      // flattenReport (`#<clé>` de l'état de base quand il y
                      // a plusieurs états : clé de variante ou chaîne).
                      const lineSlot = sr
                        ? `${sr.slot}${sr.burst !== undefined ? `b${sr.burst}` : ''}${
                            states.length > 1 ? `#${states[0].chain}` : ''
                          }`
                        : null;
                      const obsKey = lineSlot !== null ? `${lineSlot}|${br}` : null;
                      const seen = obsKey !== null ? Number(obs[obsKey]) : NaN;
                      const filled = Number.isFinite(seen) && seen > 0;
                      const delta =
                        branch && filled ? ((branch.totalDamage - seen) / seen) * 100 : undefined;
                      return (
                        <div
                          key={br}
                          className="bg-surface-raised/80 flex flex-col items-center gap-1 px-2 py-1.5"
                          title={detail}
                        >
                          <span
                            className={`flex items-center gap-1.5 font-mono text-sm font-bold tabular-nums ${
                              branch ? 'text-content' : 'text-content-muted'
                            }`}
                          >
                            {branch ? (
                              branch.totalDamage.toLocaleString()
                            ) : unsupported && (br !== 'miss' || branchOn.miss) ? (
                              <span
                                title={L.report.unsupportedHint}
                                className="text-content-muted text-2xs cursor-help font-sans font-medium italic"
                              >
                                {L.report.unsupported}
                              </span>
                            ) : (
                              '—'
                            )}
                            {branch && detail !== undefined && (
                              <span className="text-content-subtle">*</span>
                            )}
                            {/* `+` = sauvegarder CE scénario (cette ligne
                                    + le z courant), à droite du calculé — les
                                    lignes « pas encore supporté » se capturent
                                    AUSSI (valeur en attente du moteur). */}
                            {devMode &&
                              branchOn[br] &&
                              (branch || unsupported) &&
                              lineSlot !== null &&
                              obsKey && (
                                <button
                                  type="button"
                                  onClick={() => saveCell(lineSlot, br, Math.round(seen))}
                                  disabled={!filled}
                                  title={
                                    filled
                                      ? 'sauvegarder ce scénario'
                                      : 'saisir la valeur en jeu d’abord'
                                  }
                                  className="text-success hover:text-accent cursor-pointer font-mono text-base leading-none font-extrabold disabled:cursor-not-allowed disabled:opacity-35"
                                >
                                  +
                                </button>
                              )}
                          </span>
                          {devMode &&
                            branchOn[br] &&
                            (branch || unsupported) &&
                            lineSlot !== null &&
                            obsKey && (
                              <span className="flex items-center gap-1.5">
                                <input
                                  value={obs[obsKey] ?? ''}
                                  onChange={(e) =>
                                    setObs((p) => ({ ...p, [obsKey]: e.target.value }))
                                  }
                                  inputMode="numeric"
                                  placeholder="en jeu"
                                  className="border-line-subtle bg-surface-sunken/70 text-content focus:border-accent text-3xs h-6 w-24 rounded border px-1.5 text-right font-mono outline-none"
                                />
                                <span
                                  className={`text-2xs w-14 text-center font-mono ${
                                    delta === undefined
                                      ? 'text-content-subtle'
                                      : Math.abs(delta) <= DEFAULT_TOLERANCE
                                        ? 'text-success'
                                        : 'text-danger'
                                  }`}
                                >
                                  {delta !== undefined ? `${delta.toFixed(2)}%` : 'Δ'}
                                </span>
                              </span>
                            )}
                        </div>
                      );
                    })}
                  </Fragment>
                ));
              })}
              {/* DoT posés par le kit (§ 11) : UNE ligne par EFFET en
                      pied de table — le tag et les dégâts PAR TICK, rien
                      d'autre (Sevih 22/08/2026 : la durée ne compte pas).
                      Dédup `distinctDots` — la MÊME que flattenReport : la
                      clé de capture `dot:<buffId>` retrouve sa ligne au
                      rejeu. En devMode, saisie « en jeu » + Δ + « + » comme
                      les cellules de branches (dépannage d'un tick § 11). */}
              {(() => {
                const distinct = distinctDots(report?.slots ?? []);
                const sources = dotSources(report?.slots ?? [], L.report.burst);
                const passive = report?.passiveDots ?? [];
                // Un DoT dont la stat est vide garde sa place : on la demande.
                const missing = report?.dotMissingStats ?? [];
                if (!distinct.length && !passive.length && !missing.length) return null;
                const triggerLabel: Record<string, string> = {
                  ON_SPAWN: L.report.dotOnSpawn,
                  ON_TURN: L.report.dotOnTurn,
                  ON_TURN_END_DEFENDER: L.report.dotOnHit,
                };
                return (
                  <div className="bg-surface-raised/60 col-span-4 space-y-1 px-3 py-1.5">
                    <span className="text-content-subtle font-mono text-[9px] tracking-wide uppercase">
                      {L.report.dot}
                    </span>
                    {distinct.map((d, di) => {
                      const ref =
                        d.tooltipId !== undefined ? effectRefs[String(d.tooltipId)] : undefined;
                      const lineSlot = `dot:${d.buffId}`;
                      const obsKey = `${lineSlot}|normal`;
                      const seen = Number(obs[obsKey]);
                      const filled = Number.isFinite(seen) && seen > 0;
                      const delta = filled ? ((d.damagePerTick - seen) / seen) * 100 : undefined;
                      return (
                        <div
                          key={`${d.buffId}:${di}`}
                          className="flex flex-wrap items-center gap-1.5 text-xs"
                        >
                          <span className="text-content-subtle font-mono">
                            {(sources.get(dotKey(d)) ?? []).map((s) => slotLabel(s, L)).join(', ')}
                          </span>
                          {ref ? (
                            <EffectRefTag r={ref} />
                          ) : (
                            <span className="text-content-subtle font-mono">{d.buffId}</span>
                          )}
                          <span className="text-content font-mono font-bold tabular-nums">
                            {vars(L.report.dotTick, { n: d.damagePerTick.toLocaleString() })}
                          </span>
                          {d.applyProbability < 1 && (
                            <span className="text-content-subtle text-2xs">
                              {vars(L.report.dotApply, {
                                p: Math.round(d.applyProbability * 100),
                              })}
                            </span>
                          )}
                          {devMode && (
                            <span className="flex items-center gap-1.5">
                              <input
                                value={obs[obsKey] ?? ''}
                                onChange={(e) =>
                                  setObs((p) => ({ ...p, [obsKey]: e.target.value }))
                                }
                                inputMode="numeric"
                                placeholder="en jeu"
                                className="border-line-subtle bg-surface-sunken/70 text-content focus:border-accent text-3xs h-6 w-24 rounded border px-1.5 text-right font-mono outline-none"
                              />
                              <span
                                className={`text-2xs w-14 text-center font-mono ${
                                  delta === undefined
                                    ? 'text-content-subtle'
                                    : Math.abs(delta) <= DEFAULT_TOLERANCE
                                      ? 'text-success'
                                      : 'text-danger'
                                }`}
                              >
                                {delta !== undefined ? `${delta.toFixed(2)}%` : 'Δ'}
                              </span>
                              <button
                                type="button"
                                onClick={() => saveCell(lineSlot, 'normal', Math.round(seen))}
                                disabled={!filled}
                                title={
                                  filled
                                    ? 'sauvegarder ce scénario'
                                    : 'saisir la valeur en jeu d’abord'
                                }
                                className="text-success hover:text-accent cursor-pointer font-mono text-base leading-none font-extrabold disabled:cursor-not-allowed disabled:opacity-35"
                              >
                                +
                              </button>
                            </span>
                          )}
                        </div>
                      );
                    })}
                    {missing.map((m) => {
                      const ref =
                        m.tooltipId !== undefined ? effectRefs[String(m.tooltipId)] : undefined;
                      return (
                        <div
                          key={`need:${m.buffId}`}
                          className="flex flex-wrap items-center gap-1.5 text-xs"
                        >
                          {ref ? (
                            <EffectRefTag r={ref} />
                          ) : (
                            <span className="text-content-subtle font-mono">{m.buffId}</span>
                          )}
                          <span className="text-warn text-2xs">
                            {vars(L.report.dotNeed, {
                              stat: statLabelOf(m.stat),
                              side: m.side === 'target' ? L.panels.target : L.panels.attacker,
                            })}
                          </span>
                        </div>
                      );
                    })}
                    {passive.map((d, di) => {
                      const ref =
                        d.tooltipId !== undefined ? effectRefs[String(d.tooltipId)] : undefined;
                      return (
                        <div
                          key={`p:${d.buffId}:${di}`}
                          className="flex flex-wrap items-center gap-1.5 text-xs"
                        >
                          {(d.slot || (d.poses ?? 1) > 1) && (
                            <span className="text-content-subtle font-mono">
                              {[d.slot, (d.poses ?? 1) > 1 ? `×${d.poses}` : undefined]
                                .filter(Boolean)
                                .join(' ')}
                            </span>
                          )}
                          {ref ? (
                            <EffectRefTag r={ref} />
                          ) : (
                            <span className="text-content-subtle font-mono">{d.buffId}</span>
                          )}
                          <span className="text-content font-mono font-bold tabular-nums">
                            {vars(L.report.dotTick, { n: d.damagePerTick.toLocaleString() })}
                          </span>
                          <span className="text-content-subtle text-2xs">
                            {triggerLabel[d.trigger] ?? d.trigger}
                          </span>
                          {d.applyProbability < 1 && (
                            <span className="text-content-subtle text-2xs">
                              {vars(L.report.dotApply, {
                                p: Math.round(d.applyProbability * 100),
                              })}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
              {/* Pertes de PV posées par les skills (§ 14.5, reverse heal) :
                      une ligne par skill et par montant — le slot compte (le
                      module de Chaos ne suit que son type de skill). Montant
                      après le plafond du boss (BT_REVERSE_HEAL_CAP). */}
              {(() => {
                const lines = mergeByBurst(report?.slots ?? [], L.report.burst, (sr) =>
                  (sr.hpLosses ?? []).map((h) => ({
                    key: `${h.buffId}|${h.amount}|${h.applyProbability}`,
                    item: h,
                  })),
                ).map(({ slot, item }) => ({ slot, h: item }));
                if (!lines.length) return null;
                const ref = effectRefs['75'];
                return (
                  <div className="bg-surface-raised/60 col-span-4 space-y-1 px-3 py-1.5">
                    <span className="text-content-subtle font-mono text-[9px] tracking-wide uppercase">
                      {L.report.hpLoss}
                    </span>
                    {lines.map(({ slot, h }, hi) => (
                      <div
                        key={`${slot}:${h.buffId}:${hi}`}
                        className="flex flex-wrap items-center gap-1.5 text-xs"
                      >
                        <span className="text-content-subtle font-mono">{slotLabel(slot, L)}</span>
                        {ref ? (
                          <EffectRefTag r={ref} />
                        ) : (
                          <span className="text-content-subtle font-mono">{h.buffId}</span>
                        )}
                        <span className="text-content font-mono font-bold tabular-nums">
                          {h.amount.toLocaleString()}
                        </span>
                        {h.capped && (
                          <span className="text-content-subtle text-2xs">
                            {L.report.hpLossCapped}
                          </span>
                        )}
                        {h.applyProbability < 1 && (
                          <span className="text-content-subtle text-2xs">
                            {vars(L.report.dotApply, {
                              p: Math.round(h.applyProbability * 100),
                            })}
                          </span>
                        )}
                        {h.source === 'module' && (
                          <span className="text-content-subtle text-2xs">{L.chaos.module}</span>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })()}
              {/* Détonations (§ 14.6) : le skill vide d'un coup les DoT de
                      son type que le kit pose — montant par tour restant, et
                      le total quand la détonation suit la pose. */}
              {(() => {
                const lines = mergeByBurst(report?.slots ?? [], L.report.burst, (sr) =>
                  (sr.detonations ?? []).map((d) => ({
                    key: `${d.buffId}|${d.tooltipId ?? d.dotType}|${d.perTurn}`,
                    item: d,
                  })),
                ).map(({ slot, item }) => ({ slot, d: item }));
                if (!lines.length) return null;
                const det = effectRefs['56'];
                return (
                  <div className="bg-surface-raised/60 col-span-4 space-y-1 px-3 py-1.5">
                    <span className="text-content-subtle font-mono text-[9px] tracking-wide uppercase">
                      {L.report.detonation}
                    </span>
                    {lines.map(({ slot, d }, di) => {
                      const ref =
                        d.tooltipId !== undefined ? effectRefs[String(d.tooltipId)] : undefined;
                      return (
                        <div
                          key={`${slot}:${d.buffId}:${di}`}
                          className="flex flex-wrap items-center gap-1.5 text-xs"
                        >
                          <span className="text-content-subtle font-mono">
                            {slotLabel(slot, L)}
                          </span>
                          {det && <EffectRefTag r={det} />}
                          {ref ? (
                            <EffectRefTag r={ref} />
                          ) : (
                            <span className="text-content-subtle font-mono">{d.dotType}</span>
                          )}
                          <span className="text-content font-mono font-bold tabular-nums">
                            {vars(L.report.detonationPerTurn, { n: d.perTurn.toLocaleString() })}
                          </span>
                          {d.total !== undefined && d.turns !== undefined && (
                            <span className="text-content-subtle text-2xs">
                              {vars(L.report.detonationTotal, {
                                n: d.total.toLocaleString(),
                                d: d.turns,
                              })}
                            </span>
                          )}
                          {d.instances !== undefined && (
                            <span className="text-content-subtle text-2xs">
                              {vars(L.report.detonationInstances, { k: d.instances })}
                            </span>
                          )}
                          {d.capped && (
                            <span className="text-content-subtle text-2xs">
                              {L.report.hpLossCapped}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>

          {supportSkills.length > 0 && (
            <p className="text-content-subtle text-3xs text-center">
              {vars(L.report.supportSkills, {
                names: supportSkills.map((s) => s.name).join(', '),
              })}
            </p>
          )}
        </>
      )}
    </>
  );
}
