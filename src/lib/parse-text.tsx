/**
 * PARSE-TEXT — moteur des tags inline du contenu éditorial (porté tel quel, en
 * mieux : résolution 100 % CÔTÉ SERVEUR contre nos données ; le client ne
 * garde que l'interactivité des tooltips).
 *
 * Tags : {B/clé} {D/clé} (effets via l'encyclopédie), {E/élément}, {C/classe},
 * {S/stat}, {P/perso}, {SK/perso|S1..S3|Chain|Dual|Passive} (Passive =
 * « Core-Fused Passive », core-fusion uniquement ; cf. SKILL_SHORTHAND), {EE/perso},
 * {L/label|/chemin}, {I-W|A|T/nom} (équipement par nom EN → lien vers la page
 * détail), {I-I/nom} (item générique du catalogue), {AS/nom} (set d'armure,
 * tooltip 2P/4P), {U/ContentType} (condition de déblocage lue dans
 * `unlock-content.json` : « S1H-1-5 "Gustav, Once Again" », suit les tables à
 * chaque patch), {V/clé} (nombre du jeu lu dans `data/generated` via le registre
 * `game-values.ts`, formaté dans la langue). Le tag restant ({SKB/…} — skills de boss) est rendu en texte
 * stylé neutre en attendant l'extraction du domaine monstres (portage guides).
 *
 * Une clé inconnue s'affiche en ROUGE (inchangé) : c'est un signal d'erreur
 * de contenu, voulu et visible.
 */
import type { ReactNode } from 'react';
import type { Lang } from '@/lib/i18n/config';
import type { TFunction, TranslationKey } from '@/i18n';
import { lRec } from '@/lib/i18n/localize';
import { img, CLASS_SLUGS, ELEMENT_TEXT, GRADE_TEXT } from '@/lib/images';
import { STAT_ICON } from '@/lib/stats';
import { statDesc, statName } from '@/lib/data/stat-glossary';
import { SKILL_SHORTHAND, resolveSkillText, splitChainDual } from '@/lib/skills';
import { resolveEffectKey } from '@/lib/data/effects';
import { characterDisplayName, findCharacterByName, slugForId } from '@/lib/data/characters';
import {
  gearDisplayNames,
  getAmuletFamilies,
  getSetViews,
  getTalismanFamilies,
  getWeaponFamilies,
  gearPassivesText,
  gearPassiveRefs,
  withClassSuffix,
  type GearClassVariant,
  type GearFamily,
  type SetView,
} from '@/lib/data/equipment';
import { localePath } from '@/lib/navigation';
import { InlineIcon } from '@/components/inline/InlineIcon';
import { ItemInline } from '@/components/inline/ItemInline';
import { StatInline } from '@/components/inline/StatInline';
import { EffectIconTile, EffectTooltipBody } from '@/components/character/EffectChips';
import { renderGameColors } from '@/components/ui/GameText';
import type { PassiveRef, Skill, LangDict } from '@contracts';
import { getSkills } from '@/lib/data/skills';
import { getEquipmentEe } from '@/lib/data/equipment-ee';
import { getCatalog } from '@/lib/data/items';
import { unlockConditionText } from '@/lib/data/unlock-content';
import { gameValueText } from '@/lib/data/game-values';

const SKILLS = getSkills();
const EE: Record<string, { name: LangDict }> = getEquipmentEe();
// Catalogue d'items UNIFIÉ (items + monnaies + costumes + curé baked).
const ITEMS = getCatalog();

export interface ParseCtx {
  lang: Lang;
  t: TFunction;
  /**
   * Mode STRICT (guides) : une référence inconnue lève une exception au lieu
   * de s'afficher en rouge → le build SSG CASSE sur un tag mort plutôt que de
   * publier la page. Les pages tolérantes (curé perso legacy) restent en rouge.
   */
  strict?: boolean;
}

// Résolution par NOM D'AFFICHAGE EN (clé du contenu éditorial) : index partagé
// du data layer (également utilisé par les guides).
const findCharacter = findCharacterByName;

/** Référence de contenu inconnue : ROUGE en tolérant, EXCEPTION en strict. */
function unknownRef(display: string, ref: string, ctx: ParseCtx, k: number): ReactNode {
  if (ctx.strict) throw new Error(`parse-text : référence de contenu inconnue — ${ref}`);
  return (
    <span key={k} className="text-red-500">
      {display}
    </span>
  );
}

/** Chip d'effet ({B/…}/{D/…}) : tuile d'icône RECOLORÉE (comme les chips de
 * skill) + libellé + tooltip descriptif. */
function effectChip(side: 'buff' | 'debuff', key: string, ctx: ParseCtx, k: number): ReactNode {
  const eff = resolveEffectKey(side, key);
  if (!eff) return unknownRef(key, `{${side === 'buff' ? 'B' : 'D'}/${key}}`, ctx, k);
  const label = lRec(eff.name, ctx.lang) || eff.name.en || key;
  const desc = lRec(eff.desc, ctx.lang) || eff.desc.en;
  const isDebuff = side === 'debuff';
  const tooltip = (
    <EffectTooltipBody name={label} icon={eff.icon} isDebuff={isDebuff} desc={desc} />
  );
  return (
    <InlineIcon
      key={k}
      iconNode={
        eff.icon ? (
          <EffectIconTile icon={eff.icon} isDebuff={isDebuff} className="h-4.5 w-4.5" />
        ) : undefined
      }
      label={label}
      color={side === 'buff' ? 'text-buff' : 'text-debuff'}
      tooltip={tooltip}
      tooltipBg={side === 'buff' ? 'bg-buff-bg' : 'bg-debuff-bg'}
    />
  );
}

/** Chip perso ({P/…}) : lien + tooltip carte (visage, rareté, élément, classe). */
function characterChip(name: string, ctx: ParseCtx, k: number): ReactNode {
  const c = findCharacter(name);
  if (!c) return unknownRef(name, `{P/${name}}`, ctx, k);
  const display = characterDisplayName(c, ctx.lang);
  const slug = slugForId(c.id);
  const el = ctx.t(`sys.element.${c.element}` as TranslationKey);
  const cl = ctx.t(`sys.class.${c.class}` as TranslationKey);
  const tooltip = (
    <div className="flex gap-2">
      <img
        src={img.face(c.id)}
        alt={display}
        className="h-14 w-14 shrink-0 rounded"
        width={56}
        height={56}
      />
      <div className="flex flex-col gap-0.5">
        <span className="text-content-strong text-sm font-bold">{display}</span>
        <span className="text-content text-xs">{'★'.repeat(c.rarity)}</span>
        <span className={`flex items-center gap-1 text-xs ${ELEMENT_TEXT[c.element] ?? ''}`}>
          <img
            src={img.element(c.element)}
            alt=""
            aria-hidden
            className="h-4 w-4"
            width={16}
            height={16}
          />{' '}
          {el}
        </span>
        <span className="text-class flex items-center gap-1 text-xs">
          <img
            src={img.klass(c.class)}
            alt=""
            aria-hidden
            className="h-4 w-4"
            width={16}
            height={16}
          />{' '}
          {cl}
        </span>
      </div>
    </div>
  );
  return (
    <InlineIcon
      key={k}
      label={display}
      color="text-buff"
      href={slug ? localePath(ctx.lang, `/characters/${slug}`) : undefined}
      tooltip={tooltip}
    />
  );
}

/**
 * Desc de tooltip d'une famille d'équipement, MIROIR de la page détail : TOUS
 * ses passifs au palier max (pas juste le premier). `byTier` selon le type —
 * armes/amulettes par breakthrough, talismans/EE par niveau déclaré. Point
 * unique du miroir rendu/aperçu : `equipmentChip` ET `resolveSegment('I-…')`.
 */
function gearDesc(
  passives: PassiveRef[],
  kind: 'weapon' | 'amulet' | 'talisman',
  lang: Lang,
): string | undefined {
  return gearPassivesText(passives, lang, kind !== 'talisman');
}

/** Desc de tooltip d'un EE : ses passifs par niveau (byTier=false, comme la page
 * détail EE et le talisman). Texte BRUT gardant ses `<color=…>`. */
function eeDesc(eeId: string | undefined, lang: Lang): string | undefined {
  return eeId ? gearPassivesText(gearPassiveRefs(eeId) ?? [], lang, false) : undefined;
}

/**
 * Libellé d'un chip skill. `Chain`/`Dual` visent le même `chain_passive` dont le
 * nom générique (« Chain Passive ») ne distinguerait pas les deux : on prend le
 * TITRE de section coloré du jeu porté par la moitié (« Chain Companion Effect »,
 * « Dual Attack Effect »…). Repli sur le nom du skill puis le raccourci.
 */
function skillChipLabel(
  skill: Skill,
  lang: Lang,
  shorthand: string | undefined,
  desc: string,
): string {
  const key = shorthand?.trim();
  if (key === 'Chain' || key === 'Dual') {
    const m = desc.match(/<color=#ffd732>([^<]+)<\/color>/i);
    if (m) return m[1].trim();
  }
  return lRec(skill.name, lang) || skill.name.en || (shorthand ?? '');
}

/**
 * Desc du DERNIER palier d'un skill, placeholders `[Buff_C/V/T_…]` résolus et
 * `\n` littéraux convertis en vrais sauts — même résolution que la fiche perso
 * (`SkillDescription`) et que l'aperçu admin (`page.dev`). Point unique du
 * miroir rendu/aperçu : `skillChip` ET `resolveSegment('SK')` passent par ici.
 * Le texte GARDE ses balises `<color=…>` (rendues par `renderGameColors`).
 *
 * `shorthand` = raccourci éditorial : `Chain`/`Dual` visent le même
 * `chain_passive` mais n'en gardent que LEUR moitié (`splitChainDual`) — le jeu
 * décrit chaîne et duo dans une seule desc, séparées par un titre coloré.
 */
function skillDesc(skill: Skill, lang: Lang, shorthand?: string): string {
  const raw = skill.desc ? lRec(skill.desc, lang) || skill.desc.en || '' : '';
  if (!raw) return '';
  const full = resolveSkillText(raw, skill.levels[skill.levels.length - 1]?.vars).replace(
    /\\n/g,
    '\n',
  );
  const key = shorthand?.trim();
  if (key === 'Chain') return splitChainDual(full).chain;
  if (key === 'Dual') return splitChainDual(full).dual;
  return full;
}

/** Chip skill ({SK/perso|S2}) : icône + nom du skill, lien vers la fiche,
 * tooltip nom + description du dernier palier (placeholders résolus). */
function skillChip(value: string, ctx: ParseCtx, k: number): ReactNode {
  const [name, shorthand] = value.split('|');
  const c = findCharacter(name);
  const type = SKILL_SHORTHAND[shorthand?.trim() ?? ''];
  const skill = c?.skills.map((id) => SKILLS[id]).find((s) => s && s.type === type);
  if (!c || !skill) return unknownRef(value, `{SK/${value}}`, ctx, k);
  const slug = slugForId(c.id);
  const desc = skillDesc(skill, ctx.lang, shorthand);
  const label = skillChipLabel(skill, ctx.lang, shorthand, desc);
  const tooltip = desc ? (
    <div className="flex max-w-64 flex-col gap-1">
      <div className="flex items-center gap-1.5">
        {skill.icon && (
          <img
            src={img.skill(skill.icon)}
            alt=""
            aria-hidden
            width={24}
            height={24}
            className="h-6 w-6 shrink-0"
          />
        )}
        <span className="text-content-strong text-sm font-bold">{label}</span>
      </div>
      <p className="text-content text-xs whitespace-pre-line">{renderGameColors(desc)}</p>
    </div>
  ) : undefined;
  return (
    <InlineIcon
      key={k}
      icon={skill.icon ? img.skill(skill.icon) : undefined}
      label={label}
      color="text-highlight"
      href={slug ? `${localePath(ctx.lang, `/characters/${slug}`)}#skills` : undefined}
      tooltip={tooltip}
    />
  );
}

/** Chip EE ({EE/perso}) : icône + nom de l'équipement exclusif, tooltip nom +
 * effets des passifs (par niveau, comme la page détail EE). */
function eeChip(name: string, ctx: ParseCtx, k: number): ReactNode {
  const c = findCharacter(name);
  const ee = c?.ee ? EE[c.ee] : undefined;
  if (!c || !ee) return unknownRef(name, `{EE/${name}}`, ctx, k);
  const slug = slugForId(c.id);
  const label = lRec(ee.name, ctx.lang) || ee.name.en;
  const desc = eeDesc(c.ee, ctx.lang);
  const tooltip = desc ? (
    <div className="flex max-w-64 flex-col gap-1">
      <div className="flex items-center gap-1.5">
        <img
          src={img.ee(c.id)}
          alt=""
          aria-hidden
          width={24}
          height={24}
          className="h-6 w-6 shrink-0"
        />
        <span className="text-content-strong text-sm font-bold">{label}</span>
      </div>
      <p className="text-content text-xs whitespace-pre-line">{renderGameColors(desc)}</p>
    </div>
  ) : undefined;
  return (
    <InlineIcon
      key={k}
      icon={img.ee(c.id)}
      label={label}
      color="text-item-legendary"
      href={slug ? `${localePath(ctx.lang, `/characters/${slug}`)}#ee` : undefined}
      tooltip={tooltip}
    />
  );
}

/** Tags différés (boss non extraits) — rendu neutre en attendant le domaine. */
function pendingChip(value: string, k: number): ReactNode {
  const label = value.split('|')[0];
  return (
    <span key={k} className="text-equipment underline decoration-dotted">
      {label}
    </span>
  );
}

// Index des sets d'armure par nom EN, par langue (les textes 2P/4P des vues
// sont pré-localisés). Le contenu écrit « Attack » ou « Attack Set ».
const setIndexes = new Map<Lang, Map<string, SetView>>();
function findSet(name: string, lang: Lang): SetView | undefined {
  let index = setIndexes.get(lang);
  if (!index) {
    index = new Map();
    for (const v of getSetViews(lang)) {
      const en = v.name.en.trim().toLowerCase();
      index.set(en, v);
      index.set(en.replace(/\s+set$/, ''), v);
    }
    setIndexes.set(lang, index);
  }
  return index.get(name.trim().toLowerCase());
}

/** Chip set d'armure ({AS/nom}) : tuile d'armure + nom, tooltip 2P/4P. */
function setChip(name: string, ctx: ParseCtx, k: number): ReactNode {
  const set = findSet(name, ctx.lang);
  const icon = set?.pieceIcons.armor ?? Object.values(set?.pieceIcons ?? {})[0];
  if (!set || !icon) return unknownRef(name, `{AS/${name}}`, ctx, k);
  const label = lRec(set.name, ctx.lang) || set.name.en;
  // Effets au palier ENCHANTÉ (dernier), inchangé.
  const tier = set.tiers[set.tiers.length - 1];
  const tooltip = (
    <div className="flex gap-2">
      <span className="relative h-10 w-10 shrink-0">
        <img src={img.equipment(set.icon)} alt={label} className="h-full w-full object-contain" />
      </span>
      <div className="flex flex-col gap-0.5">
        <span className="text-equipment text-sm font-bold">{label}</span>
        {tier?.p2 && (
          <p className="text-xs">
            <span className="text-buff">{ctx.t('equip.set.2piece')}: </span>
            <span className="text-content">{tier.p2}</span>
          </p>
        )}
        {tier?.p4 && (
          <p className="text-xs">
            <span className="text-buff">{ctx.t('equip.set.4piece')}: </span>
            <span className="text-content">{tier.p4}</span>
          </p>
        )}
      </div>
    </div>
  );
  return (
    <ItemInline
      key={k}
      item={{ name: label, iconSrc: img.equipment(icon), grade: 'legendary' }}
      tooltip={tooltip}
      href={localePath(ctx.lang, `/equipment/${set.slug}`)}
    />
  );
}

/** Ce qu'un tag d'équipement désigne : une famille, et la VARIANTE si nommée. */
interface GearRef {
  f: GearFamily;
  variant?: GearClassVariant;
}

// Index des équipements par NOM D'AFFICHAGE EN (clé du contenu éditorial, comme
// les persos), construit une fois par type. UNE ENTRÉE PAR OBJET RÉEL : une
// famille à variantes de classe en pose cinq (Briareos/Gorgon), plus son nom nu
// en repli pour le contenu déjà écrit.
const familyIndexes: Partial<Record<'weapon' | 'amulet' | 'talisman', Map<string, GearRef>>> = {};
function findFamily(kind: 'weapon' | 'amulet' | 'talisman', name: string): GearRef | undefined {
  let index = familyIndexes[kind];
  if (!index) {
    const families =
      kind === 'weapon'
        ? getWeaponFamilies()
        : kind === 'amulet'
          ? getAmuletFamilies()
          : getTalismanFamilies();
    index = new Map();
    for (const f of families) {
      // Le nom NU d'abord : repli des textes écrits avant que les variantes
      // soient adressables — il continue de rendre la tête de famille, ce qu'il
      // a toujours fait. Ne pas le garder casserait du contenu publié.
      index.set(f.name.en.trim().toLowerCase(), { f });
      for (const { name: n, classLimit } of gearDisplayNames(f)) {
        if (!classLimit) continue;
        const variant = f.classPassives?.find((v) => v.classLimit === classLimit);
        index.set(n.en.trim().toLowerCase(), { f, ...(variant ? { variant } : {}) });
      }
    }
    familyIndexes[kind] = index;
  }
  const key = name.trim().toLowerCase();
  // Repli sur le nom nu : un suffixe de classe INCONNU (faute de frappe, classe
  // disparue) vaut mieux rendu en tête de famille qu'en référence cassée.
  return index.get(key) ?? index.get(key.replace(/\s*\[[^\]]+\]$/, ''));
}

/** Ce qu'un tag d'équipement AFFICHE — la variante prime sur la tête. */
function gearFace(
  ref: GearRef,
  lang: Lang,
): { name: string; icon: string; slug: string; passives: PassiveRef[] } {
  const { f, variant } = ref;
  return {
    name: variant
      ? lRec(withClassSuffix(f.name, variant.classLimit), lang) || f.name.en
      : lRec(f.name, lang) || f.name.en,
    icon: variant?.icon ?? f.icon,
    slug: variant?.slug ?? f.slug,
    passives: variant?.passives ?? f.passives,
  };
}

/** Chip équipement ({I-W|A|T/nom}) : tuile du haut de famille (6★ légendaire)
 * sur son cadre de rareté + nom coloré par grade + lien détail. */
function equipmentChip(
  kind: 'weapon' | 'amulet' | 'talisman',
  name: string,
  ctx: ParseCtx,
  k: number,
): ReactNode {
  const ref = findFamily(kind, name);
  if (!ref) return unknownRef(name, `{I-${kind[0].toUpperCase()}/${name}}`, ctx, k);
  // La VARIANTE prime quand le tag la nomme : sinon les cinq Briareos rendaient
  // la tuile, le passif et le lien du striker.
  const face = gearFace(ref, ctx.lang);
  return (
    <ItemInline
      key={k}
      item={{
        name: face.name,
        iconSrc: img.equipment(face.icon),
        grade: ref.f.grade,
        // Tous les passifs au palier max : l'effet montré sur la page détail —
        // le tooltip le reprend intégralement.
        desc: gearDesc(face.passives, kind, ctx.lang),
      }}
      color={GRADE_TEXT[ref.f.grade] ?? 'text-equipment'}
      href={localePath(ctx.lang, `/equipment/${face.slug}`)}
    />
  );
}

/**
 * Index des items génériques par nom EN — catalogue SERVI UNIFIÉ (items +
 * monnaies + costumes + créations curées, bakées au build), même namespace
 * d'icône `images/items/`. Client-safe : `items.json` est un import statique,
 * la curation y est déjà fusionnée (pas d'accès `node:fs` requis).
 */
type CatalogChip = { id: string; name: LangDict; desc?: LangDict; icon: string; grade: string };
let itemByName: Map<string, CatalogChip> | null = null;
function catalogIndex(): Map<string, CatalogChip> {
  if (itemByName) return itemByName;
  const m = new Map<string, CatalogChip>();
  for (const [id, e] of Object.entries(ITEMS)) {
    if (e.hidden) continue; // masqué : non référençable
    const key = e.name.en?.trim().toLowerCase();
    if (key && !m.has(key))
      m.set(key, { id, name: e.name, desc: e.desc, icon: e.icon, grade: e.grade });
  }
  itemByName = m;
  return m;
}

/** Chip item générique ({I-I/nom}) : icône + nom + description en tooltip. */
function itemChip(name: string, ctx: ParseCtx, k: number): ReactNode {
  const it = catalogIndex().get(name.trim().toLowerCase());
  if (!it) return unknownRef(name, `{I-I/${name}}`, ctx, k);
  const label = lRec(it.name, ctx.lang) || it.name.en;
  const desc = (lRec(it.desc, ctx.lang) || it.desc?.en || '').replace(/\\n/g, '\n');
  return (
    <ItemInline
      key={k}
      item={{
        name: label,
        iconSrc: img.item(it.icon),
        grade: it.grade,
        desc: desc || undefined,
      }}
    />
  );
}

/** Sous-classes que l'i18n connaît (`sys.subclass.*`) ; les classes, c'est `CLASS_SLUGS`. */
const SUBCLASS_SLUGS = new Set([
  'attacker',
  'bruiser',
  'wizard',
  'enchanter',
  'vanguard',
  'tactician',
  'sweeper',
  'phalanx',
  'reliever',
  'sage',
]);

type TagHandler = (value: string, ctx: ParseCtx, key: number) => ReactNode;

const TAG_MAP: Record<string, TagHandler> = {
  B: (v, ctx, k) => effectChip('buff', v, ctx, k),
  D: (v, ctx, k) => effectChip('debuff', v, ctx, k),
  E: (v, ctx, k) => {
    const slug = v.trim().toLowerCase();
    // Même règle que `checkTag` : en strict, un élément inconnu casse le build
    // au lieu de rendre la clé `sys.element.xxx` et une image cassée.
    if (ELEMENT_TEXT[slug] === undefined) return unknownRef(v, `{E/${v}}`, ctx, k);
    return (
      <InlineIcon
        key={k}
        icon={img.element(slug)}
        label={ctx.t(`sys.element.${slug}` as TranslationKey)}
        color={ELEMENT_TEXT[slug] ?? ''}
        underline={false}
      />
    );
  },
  C: (v, ctx, k) => {
    const [name, subclass] = v.split('|');
    const slug = name.trim().toLowerCase();
    const sub = subclass?.trim().toLowerCase();
    if (!CLASS_SLUGS.has(slug) || (sub !== undefined && !SUBCLASS_SLUGS.has(sub)))
      return unknownRef(v, `{C/${v}}`, ctx, k);
    const label = subclass
      ? ctx.t(`sys.subclass.${subclass.trim().toLowerCase()}` as TranslationKey)
      : ctx.t(`sys.class.${slug}` as TranslationKey);
    const icon = subclass ? img.subClass(subclass.trim().toLowerCase()) : img.klass(slug);
    return <InlineIcon key={k} icon={icon} label={label} color="text-class" underline={false} />;
  },
  S: (v, ctx, k) => {
    const icon = STAT_ICON[v];
    if (!icon) return unknownRef(v, `{S/${v}}`, ctx, k);
    return (
      <StatInline
        key={k}
        iconSrc={img.statIcon(icon)}
        name={statName(v, ctx.lang)}
        desc={statDesc(v, ctx.lang)}
      />
    );
  },
  P: (v, ctx, k) => characterChip(v, ctx, k),
  SK: (v, ctx, k) => skillChip(v, ctx, k),
  EE: (v, ctx, k) => eeChip(v, ctx, k),
  L: (v, ctx, k) => {
    const sep = v.indexOf('|');
    const label = sep === -1 ? v : v.slice(0, sep);
    const href = sep === -1 ? '' : v.slice(sep + 1);
    // Chemin interne (`/guides/…`), ancre (`#…`) ou URL http(s) — même garde
    // que les liens markdown d'`EventBlocks` ; `javascript:` & co. n'ont rien à
    // faire dans un contenu curé, et en strict c'est une faute de contenu.
    if (href && !/^(\/[^/]|#|https?:\/\/)/.test(href)) return unknownRef(label, `{L/${v}}`, ctx, k);
    return <InlineIcon key={k} label={label} color="text-highlight" href={href || undefined} />;
  },
  // Domaine équipement : items branchés sur les familles / le catalogue.
  'I-W': (v, ctx, k) => equipmentChip('weapon', v, ctx, k),
  'I-A': (v, ctx, k) => equipmentChip('amulet', v, ctx, k),
  'I-T': (v, ctx, k) => equipmentChip('talisman', v, ctx, k),
  'I-I': (v, ctx, k) => itemChip(v, ctx, k),
  AS: (v, ctx, k) => setChip(v, ctx, k),
  // Condition de déblocage d'un contenu, en texte simple : elle se lit comme
  // si elle était tapée, mais suit les tables à chaque patch.
  U: (v, ctx, k) => {
    const text = unlockConditionText(v, ctx.lang);
    if (!text) return unknownRef(v, `{U/${v}}`, ctx, k);
    return <span key={k}>{text}</span>;
  },
  // Nombre du jeu (registre `game-values.ts`), en texte simple.
  V: (v, ctx, k) => {
    const text = gameValueText(v, ctx.lang);
    if (!text) return unknownRef(v, `{V/${v}}`, ctx, k);
    return <span key={k}>{text}</span>;
  },
  // Restant : différé (rendu neutre, pas une erreur de contenu) — les skills
  // de boss attendent l'extraction du domaine monstres (portage des guides).
  SKB: (v, _ctx, k) => pendingChip(v, k),
};

/** Forme d'une balise inline — exportée pour le test de parité entre langues
 * (`data/inline-tag-parity.test.ts`), qui doit compter ce que le rendu voit. */
export const TAG_REGEX = /\{((?:[BDSCEPLUV])|EE|AS|SKB|SK|I-(?:W|A|T|I))\/([^}]+)\}/g;

// --- Contrôle des tags (outil admin) -------------------------------------------

/** Un tag inline rencontré dans un texte éditorial + son statut de résolution. */
export interface TagCheck {
  tag: string;
  type: string;
  value: string;
  ok: boolean;
  /** Raison d'échec (type inconnu / clé sans correspondance). */
  reason?: string;
}

/**
 * Options de `checkText` — le validateur de cibles internes est INJECTÉ par
 * l'appelant (test des guides, contrôle admin). `parse-text` ne peut pas
 * importer `data/guides` (node:fs → casserait le bundle client) : il reçoit
 * donc un prédicat plutôt qu'un accès disque.
 */
export interface CheckOptions {
  /**
   * Existence d'une cible interne `/guides/...` (landing de catégorie ou fiche).
   * Absent = liens NON validés (le rendu runtime n'en passe pas ; seuls le test
   * et l'admin, qui ont les données, l'injectent).
   */
  guideHrefExists?: (href: string) => boolean;
}

/** Vérifie qu'UN tag a une correspondance dans la donnée (même résolution que le rendu). */
function checkTag(
  type: string,
  value: string,
  opts?: CheckOptions,
): { ok: boolean; reason?: string } {
  const v = value.trim();
  switch (type) {
    case 'B':
      return resolveEffectKey('buff', v) ? { ok: true } : { ok: false, reason: 'effet inconnu' };
    case 'D':
      return resolveEffectKey('debuff', v) ? { ok: true } : { ok: false, reason: 'effet inconnu' };
    case 'E':
      return ELEMENT_TEXT[v.toLowerCase()] !== undefined
        ? { ok: true }
        : { ok: false, reason: 'élément inconnu' };
    case 'C': {
      const [name, subclass] = v.split('|');
      const sub = subclass?.trim().toLowerCase();
      return CLASS_SLUGS.has(name.trim().toLowerCase()) &&
        (sub === undefined || SUBCLASS_SLUGS.has(sub))
        ? { ok: true }
        : { ok: false, reason: 'classe inconnue' };
    }
    case 'S':
      return STAT_ICON[v] ? { ok: true } : { ok: false, reason: 'stat inconnue' };
    case 'P':
      return findCharacter(v) ? { ok: true } : { ok: false, reason: 'perso inconnu' };
    case 'SK': {
      const [name, shorthand] = v.split('|');
      const c = findCharacter(name ?? '');
      if (!c) return { ok: false, reason: 'perso inconnu' };
      const t = SKILL_SHORTHAND[shorthand?.trim() ?? ''];
      if (!t) return { ok: false, reason: 'raccourci de skill inconnu' };
      return c.skills.some((id) => SKILLS[id]?.type === t)
        ? { ok: true }
        : { ok: false, reason: 'skill absent du kit' };
    }
    case 'EE': {
      const c = findCharacter(v);
      if (!c) return { ok: false, reason: 'perso inconnu' };
      return c.ee && EE[c.ee] ? { ok: true } : { ok: false, reason: 'pas d’EE' };
    }
    case 'L': {
      const sep = v.indexOf('|');
      const href = sep === -1 ? '' : v.slice(sep + 1).trim();
      // Seules les cibles INTERNES `/guides/...` sont contrôlées, et seulement
      // si un validateur est fourni. Externes, ancres, autres domaines internes
      // et liens sans href (label seul) passent — hors périmètre.
      if (opts?.guideHrefExists && /^\/guides(\/|$)/.test(href)) {
        return opts.guideHrefExists(href)
          ? { ok: true }
          : { ok: false, reason: 'guide lié introuvable' };
      }
      return { ok: true };
    }
    case 'AS':
      return findSet(v, 'en') ? { ok: true } : { ok: false, reason: 'set inconnu' };
    case 'U':
      return unlockConditionText(v, 'en')
        ? { ok: true }
        : { ok: false, reason: 'contenu de déblocage inconnu' };
    case 'V':
      return gameValueText(v, 'en')
        ? { ok: true }
        : { ok: false, reason: 'valeur du jeu inconnue' };
    case 'SKB':
      return { ok: true }; // différé (domaine monstres) — rendu neutre, pas une erreur
    case 'I-W':
      return findFamily('weapon', v) ? { ok: true } : { ok: false, reason: 'arme inconnue' };
    case 'I-A':
      return findFamily('amulet', v) ? { ok: true } : { ok: false, reason: 'amulette inconnue' };
    case 'I-T':
      return findFamily('talisman', v) ? { ok: true } : { ok: false, reason: 'talisman inconnu' };
    case 'I-I':
      return catalogIndex().has(v.trim().toLowerCase())
        ? { ok: true }
        : { ok: false, reason: 'item inconnu' };
    default:
      return { ok: false, reason: 'type de tag inconnu' };
  }
}

/**
 * Aplatit un texte à tags en TEXTE BRUT (JSON-LD, meta descriptions) : chaque
 * tag est remplacé par son premier segment de payload — le nom visible dans la
 * quasi-totalité des cas (`{P/Delta}` → « Delta », `{L/label|/chemin}` →
 * « label », `{E/fire}` → « fire »). Approximation lisible et fidèle, sans
 * résolution : un schéma n'a pas besoin d'icônes ni de tooltips.
 *
 * Exception, `{U/ContentType}` : sa valeur est un code, pas un nom. Avec `lang`,
 * il devient la condition en texte (« S1H-1-5 "Gustav, Once Again" ») ; sans
 * langue, le code reste. Idem `{V/clé}` : le nombre formaté avec `lang`, la clé
 * sans.
 */
export function plainInlineText(text: string, lang?: Lang): string {
  return text
    .replace(/\{U\/([^}]+)\}/g, (...m: string[]) =>
      lang ? (unlockConditionText(m[1], lang) ?? m[1]) : m[1],
    )
    .replace(/\{V\/([^}]+)\}/g, (...m: string[]) =>
      lang ? (gameValueText(m[1], lang) ?? m[1]) : m[1],
    )
    .replace(/\{[A-Z-]+\/([^}|]*)(?:\|[^}]*)?\}/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Contrôle d'un texte éditorial : tous les tags `{TYPE/valeur}` rencontrés,
 * avec leur statut de correspondance — y compris les tags MALFORMÉS que le
 * moteur de rendu ignorerait silencieusement (type hors liste).
 */
export function checkText(text: string, opts?: CheckOptions): TagCheck[] {
  const out: TagCheck[] = [];
  for (const m of text.matchAll(/\{([A-Z-]+)\/([^}]+)\}/g)) {
    const [tag, type, value] = m;
    const res = TAG_MAP[type]
      ? checkTag(type, value, opts)
      : { ok: false, reason: 'type de tag inconnu' };
    out.push({ tag, type, value, ...res });
  }
  return out;
}

/**
 * Ponctuation fermante collée à un tag. Le chip est un bloc en ligne : le
 * navigateur s'autorise à couper juste après, et laisse un point seul sur sa ligne.
 */
const GLUED_PUNCTUATION = /^[\u00a0\u202f]?[.,;:!?)\]。、，．！？；：）」』】]+/;

/**
 * `nowrap` n'agit que s'il entoure DIRECTEMENT le bloc du chip : un élément
 * intermédiaire en `normal` rouvre la coupure. Le retour à la ligne est donc
 * rendu au bloc lui-même, pour qu'un long libellé puisse toujours se replier.
 */
const GLUED_CLASS =
  'whitespace-nowrap [&_.inline-flex]:whitespace-normal [&_button]:whitespace-normal';

/**
 * Parse un texte éditorial (tags inline + sauts de ligne) en nœuds React.
 * Server-safe : appeler depuis un Server Component avec `{ lang, t }`.
 */
export function parseText(text: string, ctx: ParseCtx): ReactNode {
  if (!text) return null;

  // Strict : un TYPE de tag hors liste ne matche pas TAG_REGEX et passerait en
  // texte brut — le motif générique (celui de checkText) l'attrape et on casse.
  if (ctx.strict) {
    for (const m of text.matchAll(/\{([A-Z-]+)\/([^}]+)\}/g)) {
      if (!TAG_MAP[m[1]]) throw new Error(`parse-text : type de tag inconnu — ${m[0]}`);
    }
  }

  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let key = 0;
  let match: RegExpExecArray | null;
  TAG_REGEX.lastIndex = 0;

  while ((match = TAG_REGEX.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(...splitLineBreaks(text.slice(lastIndex, match.index), key));
      key += 100;
    }
    const [, tagType, value] = match;
    const handler = TAG_MAP[tagType];
    const chip = handler ? handler(value, ctx, key++) : unknownRef(match[0], match[0], ctx, key++);
    lastIndex = TAG_REGEX.lastIndex;
    // `{U/…}` et `{V/…}` sont du simple texte : il se coupe déjà correctement.
    const glued =
      tagType !== 'U' && tagType !== 'V'
        ? GLUED_PUNCTUATION.exec(text.slice(lastIndex))?.[0]
        : undefined;
    if (glued) {
      parts.push(
        <span key={`g${key++}`} className={GLUED_CLASS}>
          {chip}
          {glued}
        </span>,
      );
      lastIndex += glued.length;
    } else {
      parts.push(chip);
    }
  }
  if (lastIndex < text.length) parts.push(...splitLineBreaks(text.slice(lastIndex), key));

  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0];
  return parts;
}

// --- Descripteurs d'aperçu (outil admin) ---------------------------------------
//
// L'éditeur inline (admin) ne peut pas rendre `parseText` dans le navigateur :
// ses résolveurs d'effets/équipement lisent la couche curée sur disque. On
// expose donc la RÉSOLUTION (server) sous forme de DONNÉES pures — mêmes
// résolveurs, mêmes icônes/couleurs/liens — que le composant client rend avec
// les VRAIS composants inline. Aucune dérive : les lookups sont partagés avec
// les handlers ci-dessus ; seule la mise en forme (déjà triviale) est projetée.

/** Un segment d'un texte éditorial résolu, en données sérialisables. */
export type InlineSegment =
  | { t: 'text'; s: string }
  | { t: 'br' }
  | { t: 'unknown'; s: string }
  | { t: 'icon'; label: string; color: string; icon?: string; href?: string; underline: boolean; desc?: string } // prettier-ignore
  | { t: 'effect'; label: string; color: string; icon?: string; isDebuff: boolean; desc?: string }
  | { t: 'item'; name: string; iconSrc: string; grade: string; color: string; href?: string; desc?: string } // prettier-ignore
  | { t: 'stat'; name: string; iconSrc?: string; desc?: string };

/** Résout UN tag en descripteur (ou `unknown` = rouge), miroir de `TAG_MAP`. */
function resolveSegment(type: string, value: string, lang: Lang, t: TFunction): InlineSegment {
  const unknown = (): InlineSegment => ({ t: 'unknown', s: `{${type}/${value}}` });
  switch (type) {
    case 'B':
    case 'D': {
      const side = type === 'B' ? 'buff' : 'debuff';
      const eff = resolveEffectKey(side, value);
      if (!eff) return unknown();
      return {
        t: 'effect',
        label: lRec(eff.name, lang) || eff.name.en || value,
        color: side === 'buff' ? 'text-buff' : 'text-debuff',
        icon: eff.icon,
        isDebuff: side === 'debuff',
        desc: lRec(eff.desc, lang) || eff.desc.en || undefined,
      };
    }
    case 'E': {
      const slug = value.trim().toLowerCase();
      return {
        t: 'icon',
        label: t(`sys.element.${slug}` as TranslationKey),
        color: ELEMENT_TEXT[slug] ?? '',
        icon: img.element(slug),
        underline: false,
      };
    }
    case 'C': {
      const [name, subclass] = value.split('|');
      const label = subclass
        ? t(`sys.subclass.${subclass.trim().toLowerCase()}` as TranslationKey)
        : t(`sys.class.${name.trim().toLowerCase()}` as TranslationKey);
      const icon = subclass
        ? img.subClass(subclass.trim().toLowerCase())
        : img.klass(name.trim().toLowerCase());
      return { t: 'icon', label, color: 'text-class', icon, underline: false };
    }
    case 'S': {
      const icon = STAT_ICON[value];
      if (!icon) return unknown();
      return { t: 'stat', name: statName(value, lang), iconSrc: img.statIcon(icon), desc: statDesc(value, lang) }; // prettier-ignore
    }
    case 'P': {
      const c = findCharacter(value);
      if (!c) return unknown();
      const slug = slugForId(c.id);
      return {
        t: 'icon',
        label: characterDisplayName(c, lang),
        color: 'text-buff',
        href: slug ? localePath(lang, `/characters/${slug}`) : undefined,
        underline: true,
      };
    }
    case 'SK': {
      const [name, shorthand] = value.split('|');
      const c = findCharacter(name);
      const skType = SKILL_SHORTHAND[shorthand?.trim() ?? ''];
      const skill = c?.skills.map((id) => SKILLS[id]).find((s) => s && s.type === skType);
      if (!c || !skill) return unknown();
      const slug = slugForId(c.id);
      const desc = skillDesc(skill, lang, shorthand);
      return {
        t: 'icon',
        label: skillChipLabel(skill, lang, shorthand, desc),
        color: 'text-highlight',
        icon: skill.icon ? img.skill(skill.icon) : undefined,
        href: slug ? `${localePath(lang, `/characters/${slug}`)}#skills` : undefined,
        underline: true,
        desc: desc || undefined,
      };
    }
    case 'EE': {
      const c = findCharacter(value);
      const ee = c?.ee ? EE[c.ee] : undefined;
      if (!c || !ee) return unknown();
      const slug = slugForId(c.id);
      return {
        t: 'icon',
        label: lRec(ee.name, lang) || ee.name.en,
        color: 'text-item-legendary',
        icon: img.ee(c.id),
        href: slug ? `${localePath(lang, `/characters/${slug}`)}#ee` : undefined,
        underline: true,
        desc: eeDesc(c.ee, lang) || undefined,
      };
    }
    case 'L': {
      const sep = value.indexOf('|');
      const label = sep === -1 ? value : value.slice(0, sep);
      const href = sep === -1 ? '' : value.slice(sep + 1);
      return {
        t: 'icon',
        label,
        color: 'text-highlight',
        href: href || undefined,
        underline: true,
      };
    }
    case 'I-W':
    case 'I-A':
    case 'I-T': {
      const kind = type === 'I-W' ? 'weapon' : type === 'I-A' ? 'amulet' : 'talisman';
      const ref = findFamily(kind, value);
      if (!ref) return unknown();
      // MIROIR d'`equipmentChip` — l'aperçu admin doit montrer la variante que
      // la page publiera, pas la tête de famille.
      const face = gearFace(ref, lang);
      return {
        t: 'item',
        name: face.name,
        iconSrc: img.equipment(face.icon),
        grade: ref.f.grade,
        color: GRADE_TEXT[ref.f.grade] ?? 'text-equipment',
        href: localePath(lang, `/equipment/${face.slug}`),
        desc: gearDesc(face.passives, kind, lang),
      };
    }
    case 'I-I': {
      const it = catalogIndex().get(value.trim().toLowerCase());
      if (!it) return unknown();
      return {
        t: 'item',
        name: lRec(it.name, lang) || it.name.en,
        iconSrc: img.item(it.icon),
        grade: it.grade,
        color: 'text-equipment',
        desc: (lRec(it.desc, lang) || it.desc?.en || '').replace(/\\n/g, '\n') || undefined,
      };
    }
    case 'AS': {
      const set = findSet(value, lang);
      const icon = set?.pieceIcons.armor ?? Object.values(set?.pieceIcons ?? {})[0];
      if (!set || !icon) return unknown();
      return {
        t: 'item',
        name: lRec(set.name, lang) || set.name.en,
        iconSrc: img.equipment(icon),
        grade: 'legendary',
        color: 'text-equipment',
        href: localePath(lang, `/equipment/${set.slug}`),
      };
    }
    case 'U': {
      const text = unlockConditionText(value, lang);
      return text ? { t: 'text', s: text } : unknown();
    }
    case 'V': {
      const text = gameValueText(value, lang);
      return text ? { t: 'text', s: text } : unknown();
    }
    case 'SKB':
      // Différé (skills de boss) : rendu neutre stylé, comme `pendingChip`.
      return { t: 'icon', label: value.split('|')[0], color: 'text-equipment', underline: true };
    default:
      return unknown();
  }
}

/**
 * Résout un texte éditorial en SEGMENTS de données (aperçu admin) : mêmes tags
 * et mêmes résolveurs que `parseText`, mais projetés en descripteurs purs
 * (sérialisables), rendus côté client par les vrais composants inline. Tolérant
 * (un tag mort devient un segment `unknown` = rouge) — c'est un aperçu, pas un build.
 */
export function resolveInlineSegments(text: string, ctx: ParseCtx): InlineSegment[] {
  if (!text) return [];
  const segments: InlineSegment[] = [];
  const pushText = (raw: string) => {
    const lines = raw.split(/\\n|\r?\n/);
    lines.forEach((line, i) => {
      if (i > 0) segments.push({ t: 'br' });
      if (line) segments.push({ t: 'text', s: line });
    });
  };
  let last = 0;
  // Même motif que le rendu (`TAG_REGEX`), copie neuve : `matchAll` sur une
  // regex globale partagée dépendrait de son `lastIndex`.
  for (const m of text.matchAll(new RegExp(TAG_REGEX.source, 'g'))) {
    const at = m.index ?? 0;
    if (at > last) pushText(text.slice(last, at));
    segments.push(resolveSegment(m[1], m[2], ctx.lang, ctx.t));
    last = at + m[0].length;
  }
  if (last < text.length) pushText(text.slice(last));
  return segments;
}

/** Coupe sur les sauts de ligne (littéraux `\n` inclus) et insère des <br/>. */
function splitLineBreaks(text: string, startKey: number): ReactNode[] {
  const lines = text.split(/\\n|\r?\n/);
  const result: ReactNode[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (i > 0) result.push(<br key={`br${startKey + i}`} />);
    if (lines[i]) result.push(lines[i]);
  }
  return result;
}
