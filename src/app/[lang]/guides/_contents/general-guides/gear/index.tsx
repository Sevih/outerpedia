/**
 * Guide « Equipment Guide » (gear) — 7 onglets (Bases, Upgrading, Ascension,
 * Obtaining, Presets, Chaos, FAQ).
 *
 * Les tables NUMÉRIQUES DÉRIVENT des données de jeu, pas de hardcode :
 *   - comparaison d'enhancement → `enhance.json` `examples` (base au +10 par `mainOptionAt`, float32 du client) ;
 *   - exemples de breakthrough → `getEquipmentDetail` (arme + sets, T0 vs T4) ;
 *   - ascension (activation, steps +11→+15, bonus +15, reroll) → `getAscensionView`
 *     (source `enhance.json`, générique par groupe arme/armure).
 * La PROSE et les règles non structurées (substats, tips, priorité) sont
 * éditoriales (labels.ts). Server Component ; items en tuile à cadre de rareté.
 */
import type { ReactNode } from 'react';
import type { Lang } from '@/lib/i18n/config';
import { getT, type TranslationKey } from '@/i18n';
import { lRec } from '@/lib/i18n/localize';
import { parseText, plainInlineText, type ParseCtx } from '@/lib/parse-text';
import { img } from '@/lib/images';
import { ItemInline } from '@/components/inline/ItemInline';
import { itemChipByName } from '@/components/guides/editorial/banner/items';
import { InlineIcon } from '@/components/inline/InlineIcon';
import { EquipmentIcon } from '@/components/equipment/EquipmentIcon';
import { SkillDescription } from '@/components/character/SkillDescription';
import { SegmentedTabs, type TabItem } from '@/components/guides/SegmentedTabs';
import {
  Prose,
  Callout,
  MiniPanel,
  DotList,
  NumberedList,
  QACard,
  TableShell,
  GoldAmount,
} from '@/components/guides/editorial/blocks';
import { getCatalog } from '@/lib/data/items';
import { getAscensionView, getEquipmentDetail } from '@/lib/data/equipment-detail';
import { GRADE_RANK } from '@/lib/data/gear-order';
import type { LocalizedText } from '@contracts';
import { getEnhanceRules } from '@/lib/data/equipment-enhance';
import { mainOptionAt } from '@/lib/damage/item';
import { getBreakLimits } from '@/lib/data/equipment-break-limits';
import { LABELS } from './labels';
import { moduleLinksByClass, prismFamilies, reactorLinks, type ChaosLink } from './chaos-data';
import { PropertyDiagram } from './PropertyDiagram';

const rules = getEnhanceRules();

/** Palier de breakthrough max (T0 → T4) — dérivé du nb de facteurs breakLimits. */
const MAX_TIER = Math.max(0, ...Object.values(getBreakLimits()).map((b) => b.factors.length));

/** Matériaux d'un `subType` du catalogue, triés par rareté (par nom EN). */
function catalogMaterials(subType: string, contains?: string): string[] {
  return Object.values(getCatalog())
    .filter((e) => e.subType === subType && (!contains || (e.name.en ?? '').includes(contains)))
    .sort((a, b) => (GRADE_RANK[a.grade] ?? 9) - (GRADE_RANK[b.grade] ?? 9))
    .map((e) => e.name.en)
    .filter((n): n is string => !!n);
}

// Hammers et catalysts DÉRIVENT du catalogue (un item par rareté). Les reset
// scrolls partagent le subType des catalysts → filtre sur « Catalyst ».
const HAMMER_ITEMS = catalogMaterials('material_equip_enchant');
const CATALYST_ITEMS = catalogMaterials('material_equip_transcend', 'Catalyst');
// Glunites : le subType breaklimit contient ~20 variantes nommées (glunites de
// substitution par arme) → sélection ÉDITORIALE des 4 génériques, non dérivable.
const GLUNITE_ITEMS = ['Glunite', 'Refined Glunite', 'Event Glunite', 'Armor Glunite'];

/** Étiquette de rareté (comparaison d'enhancement) par grade dérivé. */
const ENHANCE_LABEL: Record<string, LocalizedText> = {
  normal: LABELS.enhanceLabel_normal,
  rare: LABELS.enhanceLabel_epic,
  unique: LABELS.enhanceLabel_legendary,
};

/** Carte de section des onglets. */
function Card({ children }: { children: ReactNode }) {
  return (
    <div className="border-line bg-surface-raised/60 space-y-3 rounded-xl border p-4 md:p-5">
      {children}
    </div>
  );
}

/** Titre de carte, numéroté en option. */
function Heading({ n, children }: { n?: number; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      {n !== undefined && (
        <span className="bg-ed-sky/10 border-ed-sky/30 text-ed-sky inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-bold">
          {n}
        </span>
      )}
      <span className="text-content-strong text-base font-semibold">{children}</span>
    </div>
  );
}

export default async function GearGuide({ lang }: { lang: Lang }) {
  const t = await getT(lang);
  const ctx: ParseCtx = { lang, t, strict: true };
  const L = (msg: LocalizedText): string => lRec(msg, lang) || msg.en || '';
  const P = (msg: LocalizedText): ReactNode => parseText(L(msg), ctx);
  /** Texte brut (libellé, titre, gabarit) : tags `{V/…}` résolus en nombre formaté. */
  const V = (msg: LocalizedText): string => plainInlineText(L(msg), lang);
  const fmt = (n: number): string => n.toLocaleString('en-US');

  // ── Dérivations de jeu ──
  const enhanceMult = 1 + rules.enhanceFactor * rules.maxEnhance; // ×5 au +10
  const axWeapon = getAscensionView('weapon', lang);
  const axArmor = getAscensionView('armor', lang);
  const surefire = getEquipmentDetail('surefire-greatsword', lang);
  const immunity = getEquipmentDetail('immunity-set', lang);
  const penetration = getEquipmentDetail('penetration-set', lang);
  const activationPct = Math.round((rules.singularity.activation.factor / enhanceMult) * 100);
  const stepPct = (i: number): number =>
    Math.round(((rules.singularity.steps[i]?.factor ?? 0) / enhanceMult) * 100);
  // Couleurs des grades C→S+ (déclarées par le jeu dans chaque bonus).
  const gradeColor: Record<string, string> = {};
  for (const g of axWeapon.bonuses[0]?.grades ?? []) gradeColor[g.grade] = g.color;
  const GRADES = ['C', 'B', 'A', 'S', 'S+'];

  /** Tuile depuis un nom d'item du catalogue ; nom inconnu = build cassé. */
  const chipByName = (name: string, size = 22): ReactNode => (
    <ItemInline item={itemChipByName(name, lang)} size={size} color="text-content" />
  );

  /** Tuiles de matériaux d'ascension (icônes namespace équipement). */
  const matTiles = (mats: typeof axWeapon.activation.materials): ReactNode => (
    <span className="inline-flex flex-wrap items-center gap-2">
      {mats.map((mm) => (
        <span key={mm.icon} className="inline-flex items-center gap-1 whitespace-nowrap">
          <ItemInline
            item={{
              name: mm.name,
              iconSrc: img.equipment(mm.icon),
              grade: mm.grade,
              desc: mm.desc,
            }}
            size={20}
            color="text-content"
          />
          <span className="text-content">×{mm.count}</span>
        </span>
      ))}
    </span>
  );

  const th = (label: ReactNode, cls = 'text-left') => (
    <th className={`px-3 py-2 font-medium ${cls}`}>{label}</th>
  );

  /** Barre de 6 segments : jaune = roll initial, orange = ajouté au reforge. */
  const SubstatBar = ({ roll, reforge }: { roll: number; reforge: number }) => (
    <span className="inline-flex gap-1">
      {Array.from({ length: 6 }, (_, i) => {
        const cls =
          i < roll
            ? 'bg-substat-roll'
            : i < roll + reforge
              ? 'bg-substat-reforge'
              : 'bg-substat-empty';
        return <span key={i} className={`h-2 w-8 rounded-sm ${cls}`} />;
      })}
    </span>
  );

  // ════════════════════════════ Onglet : Bases ════════════════════════════
  const PROP_ROWS = [
    { key: 'stars', label: L(LABELS.prop_stars) },
    { key: 'reforge', label: L(LABELS.prop_reforge) },
    { key: 'rarity', label: L(LABELS.prop_rarity) },
    { key: 'upgrade', label: V(LABELS.prop_upgrade) },
    { key: 'tier', label: V(LABELS.prop_tier) },
    { key: 'set', label: L(LABELS.prop_set) },
    { key: 'class', label: L(LABELS.prop_class) },
  ];
  const basicsPanel = (
    <div className="space-y-4 text-sm">
      <Card>
        <Heading>{L(LABELS.basics_overviewTitle)}</Heading>
        <Prose>
          {L(LABELS.basics_overviewText)}{' '}
          <span className="text-ed-rose font-semibold">{L(LABELS.basics_weapon)}</span>
          {', '}
          <span className="text-ed-violet font-semibold">{L(LABELS.basics_accessory)}</span>
          {', '}
          <span className="text-ed-sky font-semibold">{L(LABELS.basics_armor)}</span>
          {L(LABELS.basics_gearTypesEnd)}
        </Prose>
      </Card>

      <Card>
        <Heading>{L(LABELS.basics_propertiesTitle)}</Heading>
        <Prose>{L(LABELS.basics_propertiesText)}</Prose>
        {surefire && (
          <PropertyDiagram
            rows={PROP_ROWS}
            icon={surefire.icon}
            classType={surefire.classLimits?.[0]}
            effectIcon={surefire.passives[0]?.icon}
          />
        )}
      </Card>

      <Card>
        <Heading>{L(LABELS.basics_substatsTitle)}</Heading>
        <Prose>{L(LABELS.basics_substatsRule)}</Prose>
        <Prose>{L(LABELS.basics_substatsColorIntro)}</Prose>
        <div className="space-y-2">
          <SubstatBar roll={3} reforge={2} />
          <ul className="space-y-1">
            <li className="flex items-center gap-2">
              <span className="bg-substat-roll h-2.5 w-2.5 rounded-sm" />
              <span className="text-content">{L(LABELS.color_yellow)}</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="bg-substat-reforge h-2.5 w-2.5 rounded-sm" />
              <span className="text-content">{L(LABELS.color_orange)}</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="bg-substat-empty h-2.5 w-2.5 rounded-sm" />
              <span className="text-content">{L(LABELS.color_gray)}</span>
            </li>
          </ul>
        </div>
        <Callout accent="amber" label={L(LABELS.basics_maxYellowTitle)}>
          {L(LABELS.basics_maxYellowText)}
        </Callout>
        <Prose>{L(LABELS.basics_segmentsSchemaNote)}</Prose>
      </Card>
    </div>
  );

  // ═══════════════════════════ Onglet : Upgrading ═══════════════════════════
  const METHODS = [
    { title: LABELS.method_enhance_title, desc: LABELS.method_enhance_desc },
    { title: LABELS.method_reforge_title, desc: LABELS.method_reforge_desc },
    { title: LABELS.method_breakthrough_title, desc: LABELS.method_breakthrough_desc },
    { title: LABELS.method_changeStats_title, desc: LABELS.method_changeStats_desc },
  ];
  const matList = (items: string[]): ReactNode => (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-content-subtle">{L(LABELS.materials)}</span>
      {items.map((it) => (
        <span key={it}>{chipByName(it)}</span>
      ))}
    </div>
  );

  const upgradingPanel = (
    <div className="space-y-4 text-sm">
      <Prose>{L(LABELS.upgrading_intro)}</Prose>
      <div className="grid gap-3 sm:grid-cols-2">
        {METHODS.map((m, i) => (
          <MiniPanel
            key={i}
            accent={(['emerald', 'violet', 'amber', 'cyan'] as const)[i]}
            title={L(m.title)}
          >
            {L(m.desc)}
          </MiniPanel>
        ))}
      </div>

      {/* Enhance */}
      <Card>
        <Heading n={1}>{L(LABELS.method_enhance_title)}</Heading>
        <Prose>{P(LABELS.enhanceText)}</Prose>
        {matList(HAMMER_ITEMS)}
        <Callout accent="emerald" label={L(LABELS.tip)}>
          <ul className="m-0 list-disc space-y-1 pl-4">
            <li>{L(LABELS.enhanceTip1)}</li>
            <li>{L(LABELS.enhanceTip2)}</li>
            <li>{L(LABELS.enhanceTip3)}</li>
          </ul>
        </Callout>
        <div className="space-y-2">
          <div className="text-content-strong font-semibold">
            {L(LABELS.enhanceComparisonTitle)}
          </div>
          <div className="flex flex-wrap justify-center gap-6">
            {rules.examples.map((ex) => (
              <div key={`${ex.grade}-${ex.star}`} className="flex w-36 flex-col items-center gap-2">
                <span className="text-content-subtle text-xs">
                  {L(ENHANCE_LABEL[ex.grade] ?? LABELS.enhanceLabel_normal)}
                </span>
                <EquipmentIcon
                  icon={`TI_Equipment_Weapon_0${ex.star}`}
                  grade={ex.grade}
                  stars={ex.star}
                  size={60}
                />
                <span className="text-content font-mono text-sm">
                  {ex.statKey} {fmt(ex.base)}
                </span>
                <span className="text-content-subtle">↓ +{rules.maxEnhance}</span>
                <EquipmentIcon
                  icon={`TI_Equipment_Weapon_0${ex.star}`}
                  grade={ex.grade}
                  stars={ex.star}
                  enhanceLevel={rules.maxEnhance}
                  size={60}
                />
                <span className="text-success font-mono text-sm font-semibold">
                  {ex.statKey} {fmt(mainOptionAt(ex.base, rules, rules.maxEnhance, 0))}
                </span>
              </div>
            ))}
          </div>
          <p className="text-content-subtle text-xs italic">{P(LABELS.enhanceComparisonNote)}</p>
        </div>
      </Card>

      {/* Reforge */}
      <Card>
        <Heading n={2}>{L(LABELS.method_reforge_title)}</Heading>
        <Prose>{L(LABELS.reforgeText)}</Prose>
        {matList(CATALYST_ITEMS)}
        <Callout accent="violet" label={L(LABELS.note)}>
          {L(LABELS.reforgeTip)}
        </Callout>
        <div className="text-content-strong font-semibold">{L(LABELS.reforgeHowTitle)}</div>
        <NumberedList accent="violet" items={[L(LABELS.reforgeStep1), L(LABELS.reforgeStep2)]} />
        <Callout accent="violet" label={L(LABELS.reforgeLimitTitle)}>
          {L(LABELS.reforgeLimitText)}
        </Callout>
      </Card>

      {/* Breakthrough */}
      <Card>
        <Heading n={3}>{L(LABELS.method_breakthrough_title)}</Heading>
        <Prose>{P(LABELS.breakthroughText)}</Prose>
        {matList(GLUNITE_ITEMS)}
        <Callout accent="amber" label={L(LABELS.note)}>
          {L(LABELS.breakthroughTip)}
        </Callout>
        <div className="text-content-strong font-semibold">
          {L(LABELS.breakthroughExamplesTitle)}
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          {surefire && (
            <div className="border-line-subtle bg-surface-overlay/40 space-y-2 rounded-lg border p-3">
              <div className="flex items-center gap-2">
                <EquipmentIcon
                  icon={surefire.icon}
                  grade="unique"
                  stars={surefire.star}
                  tier={MAX_TIER}
                  overlayIcon={surefire.passives[0]?.icon}
                  size={44}
                />
                <span className="text-content-strong text-sm font-semibold">{surefire.name}</span>
              </div>
              {surefire.slots[0]?.options[0] && (
                <div className="text-content flex items-center gap-2 text-xs">
                  <span>ATK</span>
                  <span className="font-mono">{fmt(surefire.slots[0].options[0].base)}</span>
                  <span className="text-content-subtle">→ T{MAX_TIER}</span>
                  <span className="text-success font-mono font-semibold">
                    {fmt(mainOptionAt(surefire.slots[0].options[0].raw, rules, 0, MAX_TIER))}
                  </span>
                </div>
              )}
              {surefire.passives[0]?.texts?.length ? (
                <div className="space-y-1 text-xs">
                  <SkillDescription
                    desc={surefire.passives[0].texts[0]}
                    className="text-content-muted"
                  />
                  <div className="text-content-subtle">↓ T{MAX_TIER}</div>
                  <SkillDescription
                    desc={surefire.passives[0].texts[surefire.passives[0].texts.length - 1]}
                    className="text-content"
                  />
                </div>
              ) : null}
            </div>
          )}
          {[immunity, penetration].map(
            (set) =>
              set?.setEffects && (
                <div
                  key={set.slug}
                  className="border-line-subtle bg-surface-overlay/40 space-y-2 rounded-lg border p-3"
                >
                  <div className="flex items-center gap-2">
                    <EquipmentIcon
                      icon={set.icon}
                      grade="unique"
                      stars={set.star}
                      tier={MAX_TIER}
                      overlayIcon={set.setIcon}
                      size={44}
                    />
                    <span className="text-content-strong text-sm font-semibold">{set.name}</span>
                  </div>
                  <div className="space-y-2 text-xs">
                    {(
                      [
                        ['T0', set.setEffects.p2, set.setEffects.p4, 'text-content-muted'],
                        [
                          `T${MAX_TIER}`,
                          set.setEffects.p2e ?? set.setEffects.p2,
                          set.setEffects.p4e ?? set.setEffects.p4,
                          'text-content',
                        ],
                      ] as const
                    ).map(([tier, p2, p4, cls]) => (
                      <div key={tier}>
                        <span className="text-content-subtle text-2xs mb-1 block font-bold tracking-wide">
                          {tier}
                        </span>
                        <div className="space-y-1">
                          {(
                            [
                              ['2P', p2],
                              ['4P', p4],
                            ] as const
                          ).map(([tag, v]) =>
                            v ? (
                              <div key={tag} className="flex gap-1.5">
                                <span className="border-buff/30 bg-buff/10 text-buff text-2xs h-fit shrink-0 rounded border px-1 font-bold">
                                  {tag}
                                </span>
                                <SkillDescription desc={v} className={`${cls} inline`} />
                              </div>
                            ) : null,
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ),
          )}
        </div>
        <p className="text-content-subtle text-xs italic">{P(LABELS.breakthroughExamplesNote)}</p>
      </Card>

      {/* Change Stats */}
      <Card>
        <Heading n={4}>{L(LABELS.method_changeStats_title)}</Heading>
        <Prose>{L(LABELS.changeStatsText)}</Prose>
        <div className="grid gap-3 sm:grid-cols-2">
          <MiniPanel accent="cyan" title={L(LABELS.changeAll_title)}>
            <div className="space-y-2">
              <p className="m-0">{L(LABELS.changeAll_desc)}</p>
              <div className="flex items-center gap-2">
                <span className="text-content-subtle">{t('common.cost')}</span>
                {chipByName('Transistone (Total)', 20)}
              </div>
            </div>
          </MiniPanel>
          <MiniPanel accent="cyan" title={L(LABELS.selectChange_title)}>
            <div className="space-y-2">
              <p className="m-0">{L(LABELS.selectChange_desc)}</p>
              <div className="flex items-center gap-2">
                <span className="text-content-subtle">{t('common.cost')}</span>
                {chipByName('Transistone (Individual)', 20)}
              </div>
            </div>
          </MiniPanel>
        </div>
        <Callout accent="amber" label={L(LABELS.changeStatsWarningTitle)}>
          {L(LABELS.changeStatsWarningText)}
        </Callout>
      </Card>
    </div>
  );

  // ═══════════════════════════ Onglet : Ascension ═══════════════════════════
  const bonusTable = (bonuses: typeof axWeapon.bonuses): ReactNode => (
    <TableShell
      head={
        <tr>
          {th(t('equip.detail.effect'))}
          {th(L(LABELS.ascensionBonus_chance), 'text-center')}
          {th(L(LABELS.ascensionBonus_range), 'text-center')}
        </tr>
      }
    >
      {bonuses.map((b, i) => {
        const cMin = b.grades.find((g) => g.grade === 'C');
        const spMax = b.grades.find((g) => g.grade === 'S+');
        const split = cMin?.rangeAlt && spMax?.rangeAlt && b.splitLabels;
        return (
          <tr key={i} className="border-line-subtle border-t">
            <td className="text-content px-3 py-2">{b.name}</td>
            <td className="text-stat-accent px-3 py-2 text-center font-mono">{b.chance}%</td>
            <td className="px-3 py-2 text-center font-mono text-xs">
              <div>
                <span style={{ color: gradeColor.C }}>{cMin?.range}</span>
                <span className="text-content-subtle mx-1">→</span>
                <span style={{ color: gradeColor['S+'] }}>{spMax?.range}</span>
                {split && (
                  <span className="text-content-subtle ml-1">({b.splitLabels!.primary})</span>
                )}
              </div>
              {split && (
                <div>
                  <span style={{ color: gradeColor.C }}>{cMin?.rangeAlt}</span>
                  <span className="text-content-subtle mx-1">→</span>
                  <span style={{ color: gradeColor['S+'] }}>{spMax?.rangeAlt}</span>
                  <span className="text-content-subtle ml-1">({b.splitLabels!.alt})</span>
                </div>
              )}
            </td>
          </tr>
        );
      })}
    </TableShell>
  );

  const ascensionPanel = (
    <div className="space-y-4 text-sm">
      <Prose>{P(LABELS.ascension_intro)}</Prose>
      <div className="grid gap-3 md:grid-cols-2">
        <MiniPanel accent="emerald" title={L(LABELS.ascension_prereqTitle)}>
          {P(LABELS.ascension_prereqText)}
        </MiniPanel>
        <Callout accent="amber" label={L(LABELS.ascension_warningTitle)}>
          {L(LABELS.ascension_warningText)}
        </Callout>
      </div>

      {/* Activation */}
      <Card>
        <Heading n={1}>{L(LABELS.ascension_activationTitle)}</Heading>
        <Prose>{P(LABELS.ascension_activationDesc)}</Prose>
        <DotList
          accent="emerald"
          items={[
            P(LABELS.ascension_benefit_cap),
            `${L(LABELS.ascension_benefit_reforge)} (+${rules.singularity.addReforge})`,
            `${V(LABELS.ascension_benefit_mainStat)} (+${activationPct}%)`,
          ]}
        />
        <div className="border-line-subtle bg-surface-overlay/40 flex flex-wrap items-center gap-4 rounded-lg border p-3">
          <span className="text-content-subtle text-xs tracking-wide uppercase">
            {t('equip.detail.activation_cost')}
          </span>
          <GoldAmount value={axWeapon.activation.price} />
          {matTiles(axWeapon.activation.materials)}
        </div>
      </Card>

      {/* Steps */}
      <Card>
        <Heading n={2}>{L(LABELS.ascension_stepsTitle)}</Heading>
        <Prose>{P(LABELS.ascension_stepsDesc)}</Prose>
        <TableShell
          head={
            <tr>
              {th(t('equip.detail.step'))}
              {th(t('tools.hero-tracker.gold'), 'text-right')}
              {th(L(LABELS.ascensionTable_materials))}
              {th(t('page.character.ee.main_stat'), 'text-center')}
            </tr>
          }
        >
          {axWeapon.steps.map((s, i) => (
            <tr key={s.to} className="border-line-subtle border-t">
              <td className="text-content-strong px-3 py-2 font-mono font-semibold whitespace-nowrap">
                +{s.to - 1} <span className="text-content-subtle">→</span> +{s.to}
                {i === axWeapon.steps.length - 1 && (
                  <span className="bg-singularity/15 text-singularity text-2xs ml-1.5 rounded px-1 font-bold">
                    ★
                  </span>
                )}
              </td>
              <td className="text-stat-accent px-3 py-2 text-right font-mono whitespace-nowrap">
                {fmt(s.price)}
              </td>
              <td className="px-3 py-2">{matTiles(s.materials)}</td>
              <td className="text-success px-3 py-2 text-center font-mono">+{stepPct(i)}%</td>
            </tr>
          ))}
        </TableShell>
      </Card>

      {/* Bonus +15 */}
      <Card>
        <Heading n={3}>{V(LABELS.ascension_bonusTitle)}</Heading>
        <Prose>{L(LABELS.ascension_bonusDesc)}</Prose>
        <Callout accent="cyan" label={L(LABELS.ascension_randomTitle)}>
          {L(LABELS.ascension_randomText)}
        </Callout>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-content-subtle text-xs">{L(LABELS.ascension_gradeLegend)}</span>
          {GRADES.map((g) => (
            <span
              key={g}
              className="font-mono text-sm font-semibold"
              style={{ color: gradeColor[g] }}
            >
              {g}
            </span>
          ))}
        </div>
        <div className="space-y-2">
          <div className="text-ed-rose text-sm font-semibold">
            {L(LABELS.ascension_offensiveTitle)}
          </div>
          {bonusTable(axWeapon.bonuses)}
        </div>
        <div className="space-y-2">
          <div className="text-ed-sky text-sm font-semibold">
            {L(LABELS.ascension_defensiveTitle)}
          </div>
          {bonusTable(axArmor.bonuses)}
          <p className="text-content-subtle text-xs italic">
            {L(LABELS.ascension_defensiveSplitNote)}
          </p>
        </div>
      </Card>

      {/* Reroll */}
      <Card>
        <Heading n={4}>{L(LABELS.ascension_rerollTitle)}</Heading>
        <Prose>{P(LABELS.ascension_rerollDesc)}</Prose>
        <div className="border-line-subtle bg-surface-overlay/40 flex flex-wrap items-center gap-4 rounded-lg border p-3">
          <GoldAmount value={axWeapon.reroll.price} />
          {matTiles(axWeapon.reroll.materials)}
          <span className="text-success bg-success/10 rounded px-2 py-0.5 text-xs">
            {axWeapon.reroll.rate}%
          </span>
        </div>
      </Card>
    </div>
  );

  // ═══════════════════════════ Onglet : Obtaining ═══════════════════════════
  const PRIORITY = [
    { slot: LABELS.slot_weapons, desc: LABELS.slotDesc_weapons, cls: 'text-ed-rose' },
    { slot: LABELS.slot_accessories, desc: LABELS.slotDesc_accessories, cls: 'text-ed-violet' },
    { slot: LABELS.slot_gloves, desc: LABELS.slotDesc_gloves, cls: 'text-ed-amber' },
    { slot: LABELS.slot_otherArmor, desc: LABELS.slotDesc_otherArmor, cls: 'text-ed-sky' },
  ];
  const obtainingPanel = (
    <div className="space-y-4 text-sm">
      <Card>
        <Prose>{L(LABELS.obtaining_intro)}</Prose>
        <NumberedList
          accent="sky"
          items={[
            <span key="a">
              <strong className="text-content-strong">{L(LABELS.obt_farmBosses_title)}</strong> —{' '}
              {L(LABELS.obt_farmBosses_desc)}
            </span>,
            <span key="b">
              <strong className="text-content-strong">{L(LABELS.obt_craftArmor_title)}</strong> —{' '}
              {P(LABELS.obt_craftArmor_desc)}{' '}
              <span className="text-ed-amber">{L(LABELS.obt_craftArmor_warning)}</span>
            </span>,
            <span key="c">
              <strong className="text-content-strong">{L(LABELS.obt_preciseCraft_title)}</strong> —{' '}
              {P(LABELS.obt_preciseCraft_desc)}
            </span>,
            <span key="d">
              <strong className="text-content-strong">{L(LABELS.obt_irregularBosses_title)}</strong>{' '}
              — {L(LABELS.obt_irregularBosses_desc)}
            </span>,
          ]}
        />
      </Card>

      <Card>
        <Heading>{L(LABELS.obtaining_dropRateTitle)}</Heading>
        <Prose>
          {L(LABELS.obtaining_dropRateText_before)}
          <InlineIcon
            icon={img.item('EBT_WORLD_BOSS_TITLE')}
            label={L(LABELS.obtaining_worldlineExplorer)}
            underline={false}
          />
          {L(LABELS.obtaining_dropRateText_after)}
        </Prose>
      </Card>

      <Card>
        <Heading>{L(LABELS.obtaining_shopsTitle)}</Heading>
        <div className="grid gap-3 md:grid-cols-2">
          <MiniPanel accent="amber" title={L(LABELS.obtaining_limitedShopsTitle)}>
            <span>
              {L(LABELS.obtaining_limitedShopsText_before)}
              {chipByName('Ether', 18)}
              {L(LABELS.obtaining_limitedShopsText_after)}
            </span>
          </MiniPanel>
          <MiniPanel accent="sky" title={L(LABELS.obtaining_eventChestsTitle)}>
            {L(LABELS.obtaining_eventChestsText)}
          </MiniPanel>
        </div>
      </Card>

      <Card>
        <Heading>{L(LABELS.obtaining_priorityTitle)}</Heading>
        <Prose>{L(LABELS.obtaining_priorityIntro)}</Prose>
        <div className="space-y-2">
          {PRIORITY.map((p, i) => (
            <div
              key={i}
              className="border-line-subtle bg-surface-overlay/40 flex items-center gap-3 rounded-lg border p-3"
            >
              <span className={`text-lg font-bold ${p.cls}`}>{i + 1}</span>
              <div>
                <div className="text-content-strong font-semibold">{L(p.slot)}</div>
                <div className="text-content-muted text-xs">{L(p.desc)}</div>
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );

  // ═════════════════════════════ Onglet : Presets ═════════════════════════════
  // Ne dit que ce que confirment les textes du jeu (SYS_PRESET_*, Masters
  // League) ou ce que Sevih a constaté en jeu ; voir la note de `labels.ts`.
  const presetsPanel = (
    <div className="space-y-4 text-sm">
      <Card>
        <Prose>{L(LABELS.presets_intro)}</Prose>
      </Card>

      <Card>
        <Heading n={1}>{L(LABELS.presets_whatTitle)}</Heading>
        <DotList
          accent="sky"
          items={[
            L(LABELS.presets_what_content),
            L(LABELS.presets_what_equipGear),
            L(LABELS.presets_what_equipTeam),
            L(LABELS.presets_what_shared),
            L(LABELS.presets_what_taken),
            L(LABELS.presets_what_lock),
          ]}
        />
        <MiniPanel accent="violet" title={L(LABELS.presets_mastersTitle)}>
          {L(LABELS.presets_mastersText)}
        </MiniPanel>
      </Card>

      <Card>
        <Heading n={2}>{L(LABELS.presets_stepsTitle)}</Heading>
        <NumberedList
          accent="sky"
          items={[
            L(LABELS.presets_step1),
            L(LABELS.presets_step2),
            L(LABELS.presets_step3),
            L(LABELS.presets_step4),
            L(LABELS.presets_step5),
          ]}
        />
        <Callout accent="amber" label={L(LABELS.presets_shareTitle)}>
          {L(LABELS.presets_shareText)}
        </Callout>
      </Card>

      <Callout accent="violet" label={L(LABELS.note)}>
        {L(LABELS.presets_chaosNote)}
      </Callout>
    </div>
  );

  // ══════════════════════════════ Onglet : Chaos ══════════════════════════════
  // Patch 1.4.23 : textes du jeu et notes de patch (cf. `labels.ts`). Les
  // valeurs par rang sont sur les fiches `/equipment/<slug>` (`chaos-data.ts`) :
  // le guide y renvoie au lieu de les recopier.
  const chaosGradeLabel: Record<ChaosLink['grade'], LocalizedText> = {
    unique: LABELS.chaos_legendary,
    rare: LABELS.chaos_epic,
  };
  /** Lien vers la fiche d'une pièce : « Chaos Reactor (Legendary) ». */
  const chaosLink = (l: ChaosLink, withName = true): ReactNode => {
    const grade = L(chaosGradeLabel[l.grade]);
    const label = withName ? `${L(l.name)} (${grade})` : grade;
    return parseText(`{L/${label}|/equipment/${l.slug}}`, ctx);
  };
  const prismContentLabel: Record<string, LocalizedText> = {
    singularity: LABELS.chaos_prismSingularity,
    chaosRift: LABELS.chaos_prismChaosRift,
  };
  const chaosPanel = (
    <div className="space-y-4 text-sm">
      <Card>
        <Prose>{P(LABELS.chaos_intro)}</Prose>
        <Callout accent="amber" label={L(LABELS.note)}>
          {L(LABELS.chaos_arena)}
        </Callout>
      </Card>

      <Card>
        <Heading n={1}>{L(LABELS.chaos_reactorTitle)}</Heading>
        <Prose>{L(LABELS.chaos_reactorText)}</Prose>
        <DotList accent="amber" items={reactorLinks().map((l) => chaosLink(l))} />
        <Prose>{P(LABELS.chaos_reactorChange)}</Prose>
      </Card>

      <Card>
        <Heading n={2}>{L(LABELS.chaos_moduleTitle)}</Heading>
        <Prose>{L(LABELS.chaos_moduleText)}</Prose>
        <DotList
          accent="sky"
          items={moduleLinksByClass().map((m) => (
            <span key={m.klass}>
              <strong className="text-content-strong">
                {t(`sys.class.${m.klass}` as TranslationKey)}
              </strong>{' '}
              —{' '}
              {m.links.map((l, i) => (
                <span key={l.slug}>
                  {i > 0 ? ' · ' : null}
                  {chaosLink(l, false)}
                </span>
              ))}
            </span>
          ))}
        />
        <Prose>{P(LABELS.chaos_moduleChange)}</Prose>
      </Card>

      <Card>
        <Heading n={3}>{L(LABELS.chaos_prismTitle)}</Heading>
        <Prose>{L(LABELS.chaos_prismText)}</Prose>
        <DotList
          accent="violet"
          items={prismFamilies(lang).map((f) => (
            <span key={f.content}>
              <strong className="text-content-strong">{f.names.join(', ')}</strong> —{' '}
              {L(prismContentLabel[f.content] ?? { en: f.content })}
            </span>
          ))}
        />
        <Prose>{P(LABELS.chaos_prismLink)}</Prose>
        <MiniPanel accent="violet" title={L(LABELS.chaos_chainTitle)}>
          {P(LABELS.chaos_chainText)}
        </MiniPanel>
        <Callout accent="amber" label={L(LABELS.chaos_durabilityTitle)}>
          {P(LABELS.chaos_durabilityText)}
        </Callout>
        <DotList
          accent="violet"
          items={[
            P(LABELS.chaos_prismFuse),
            P(LABELS.chaos_prismReroll),
            L(LABELS.chaos_prismSell),
          ]}
        />
      </Card>

      <Card>
        <Heading n={4}>{L(LABELS.chaos_obtainTitle)}</Heading>
        <Prose>{L(LABELS.chaos_obtainRift)}</Prose>
      </Card>
    </div>
  );

  // ═══════════════════════════════ Onglet : FAQ ═══════════════════════════════
  const faqPanel = (
    <div className="space-y-5 text-sm">
      <div className="space-y-2">
        <div className="text-content-strong text-sm font-semibold">
          {L(LABELS.faq_qualityTitle)}
        </div>
        <QACard accent="sky" question={L(LABELS.faq_legendaryOnly_q)}>
          <p className="text-content m-0 text-sm leading-relaxed font-semibold">
            {L(LABELS.faq_legendaryOnly_a1)}
          </p>
          <Prose>{L(LABELS.faq_legendaryOnly_a2)}</Prose>
          <Prose>{L(LABELS.faq_legendaryOnly_a3)}</Prose>
        </QACard>
        <QACard accent="sky" question={L(LABELS.faq_sixVsFive_q)}>
          <Prose>{L(LABELS.faq_sixVsFive_a1)}</Prose>
          <Prose>{L(LABELS.faq_sixVsFive_a2)}</Prose>
          <Prose>{L(LABELS.faq_sixVsFive_a3)}</Prose>
        </QACard>
      </div>

      <div className="space-y-2">
        <div className="text-content-strong text-sm font-semibold">
          {L(LABELS.faq_upgradingTitle)}
        </div>
        <QACard accent="sky" question={L(LABELS.faq_transistoneUsage_q)}>
          <Prose>{L(LABELS.faq_transistoneUsage_a)}</Prose>
        </QACard>
        <QACard accent="sky" question={L(LABELS.faq_badMainStat_q)}>
          <Prose>{L(LABELS.faq_badMainStat_a)}</Prose>
        </QACard>
        <QACard accent="sky" question={L(LABELS.faq_badSubstats_q)}>
          <Prose>{P(LABELS.faq_badSubstats_a)}</Prose>
        </QACard>
      </div>

      <div className="space-y-2">
        <div className="text-content-strong text-sm font-semibold">
          {L(LABELS.faq_farmingTitle)}
        </div>
        <QACard accent="sky" question={L(LABELS.faq_howToGet_q)}>
          <Prose>{L(LABELS.faq_howToGet_intro)}</Prose>
          <ol className="text-content-muted m-0 list-decimal space-y-1 pl-5 text-sm leading-relaxed">
            <li>{L(LABELS.obt_farmBosses_desc)}</li>
            <li>
              {P(LABELS.obt_craftArmor_desc)} {L(LABELS.obt_craftArmor_warning)}
            </li>
            <li>{P(LABELS.obt_preciseCraft_desc)}</li>
            <li>{L(LABELS.obt_irregularBosses_desc)}</li>
          </ol>
        </QACard>
        <QACard accent="sky" question={L(LABELS.faq_dropBoost_q)}>
          <Prose>
            {L(LABELS.obtaining_dropRateText_before)}
            <InlineIcon
              icon={img.item('EBT_WORLD_BOSS_TITLE')}
              label={L(LABELS.obtaining_worldlineExplorer)}
              underline={false}
            />
            {L(LABELS.obtaining_dropRateText_after)}
          </Prose>
        </QACard>
        <QACard accent="sky" question={L(LABELS.faq_limitedShop_q)}>
          <Prose>
            {L(LABELS.obtaining_limitedShopsText_before)}
            {chipByName('Ether', 18)}
            {L(LABELS.obtaining_limitedShopsText_after)}
          </Prose>
        </QACard>
        <QACard accent="sky" question={L(LABELS.faq_eventChests_q)}>
          <Prose>{L(LABELS.obtaining_eventChestsText)}</Prose>
        </QACard>
      </div>
    </div>
  );

  const tabs: TabItem[] = [
    { key: 'basics', label: L(LABELS.tab_basics), content: basicsPanel },
    { key: 'upgrading', label: L(LABELS.tab_upgrading), content: upgradingPanel },
    { key: 'ascension', label: t('equip.detail.ascension'), content: ascensionPanel },
    { key: 'obtaining', label: L(LABELS.tab_obtaining), content: obtainingPanel },
    { key: 'presets', label: L(LABELS.tab_presets), content: presetsPanel },
    { key: 'chaos', label: L(LABELS.tab_chaos), content: chaosPanel },
    { key: 'faq', label: L(LABELS.tab_faq), content: faqPanel },
  ];

  return (
    <>
      <Prose>{L(LABELS.intro)}</Prose>
      <SegmentedTabs tabs={tabs} ariaLabel={L(LABELS.heading)} urlKey="tab" variant="game" />
    </>
  );
}
