/**
 * Registre des fixtures « dorées » (harnais § 3) : scénarios VÉRIFIÉS EN JEU,
 * un fichier JSON par capture dans CE dossier, importé et listé ici — le
 * panneau Debug les affiche, `fixtures.test.ts` (harnais § 4) les rejoue sans
 * UI. Le bouton « Capturer ce scénario » compose le JSON ; les dégâts
 * `observed` pré-remplis (calculés) sont à CORRIGER avec les valeurs
 * constatées en jeu avant de committer.
 */

import type { DamageFixture } from '../harness';
import skadiHarshnaS3 from './skadi-harshna-s3.json';
import skadiHarshnaCplusplusS1 from './skadi-harshna-cplusplus-s1.json';
import skadiHarshnaAS1 from './skadi-harshna-a-s1.json';
import skadiInfusionS3 from './skadi-harshna-infusion-s3.json';
import skadiInfusionBS1 from './skadi-harshna-infusion-b-s1.json';
import skadiInfusionAS1 from './skadi-harshna-infusion-a-s1.json';
import ameHarshnaES1 from './ame-harshna-e-s1.json';
import ameHarshnaES3Sakura from './ame-harshna-e-s3-sakura.json';
import ameHarshnaES3Skip from './ame-harshna-e-s3-skip.json';
import ameHarshnaES3Ume from './ame-harshna-e-s3-ume.json';
import lunaES1 from './luna-harshna-e-s1.json';
import lunaES1Crit from './luna-harshna-e-s1-crit.json';
import lunaEPlusS1 from './luna-harshna-eplus-s1.json';
import lunaDS1 from './luna-harshna-d-s1.json';
import valentineRhona from './valentine-rhona.json';
import noaRhona from './noa-rhona.json';
import noaChimera from './noa-chimera.json';
import rhonaMeteos from './rhona-meteos.json';
import rhonaMeteosHeavyStrike from './rhona-meteos-heavy-strike.json';
import carenMeteos from './caren-meteos.json';
import carenAmadeus from './caren-amadeus.json';
import carenBelialS3 from './caren-belial-s3.json';
import carenBelialS1 from './caren-belial-s1.json';
import carenBelialS1b1 from './caren-belial-s1b1.json';
import carenHarshnaS3 from './caren-harshna-s3.json';
import carenHarshnaS1 from './caren-harshna-s1.json';
import carenHarshnaS1b1 from './caren-harshna-s1b1.json';
import carenHarshnaDS1 from './caren-harshna-d-s1.json';
import carenHarshnaDplusS3 from './caren-harshna-dplus-s3.json';
import carenHarshnaCS1 from './caren-harshna-c-s1.json';
import carenHarshnaCplusS1b1 from './caren-harshna-cplus-s1b1.json';
import saeranUrdExS1 from './saeran-urd-ex-s1.json';
import saeranUrdExS3 from './saeran-urd-ex-s3.json';
import saeranUrdExplusS1b2 from './saeran-urd-explus-s1b2.json';
import saeranUrdExplusS1b2Crit from './saeran-urd-explus-s1b2-crit.json';
import saeranUrdDplusplusCounter from './saeran-urd-dplusplus-counter.json';
import saeranUrdCplusS1Crit from './saeran-urd-cplus-s1-crit.json';
import saeranUrdTeamExCounter0303 from './saeran-urd-team-ex-counter-0303.json';
import saeranUrdTeamExCounter0326 from './saeran-urd-team-ex-counter-0326.json';
import saeranUrdTeamExplusCounter0411 from './saeran-urd-team-explus-counter-0411.json';
import erisMeteosS2 from './eris-meteos-s2.json';
import erisMeteosS3 from './eris-meteos-s3.json';
import hdianneMeteos from './hdianne-meteos.json';
import hdianneHarshnaES1 from './hdianne-harshna-e-s1-crit.json';
import hdianneHarshnaES3 from './hdianne-harshna-e-s3-crit.json';
import hdianneHarshnaEplusS2b2 from './hdianne-harshna-eplus-s2b2-crit.json';
import hdianneHarshnaDplusplusS1 from './hdianne-harshna-dplusplus-s1-crit.json';
import hdianneVieES3 from './hdianne-vie-e-s3.json';
import hdianneVieEplusplusS2b2 from './hdianne-vie-eplusplus-s2b2-crit.json';
import hdianneVieCplusplusS1 from './hdianne-vie-cplusplus-s1-crit.json';
import hdianneChimeraES3 from './hdianne-chimera-e-s3-crit.json';
import hdianneUrdES3 from './hdianne-urd-e-s3-crit.json';
import francescaS3 from './francesca-s3.json';
import francescaS2crit from './francesca-s2-crit.json';
import francescaS2 from './francesca-s2.json';
import francescaS2b2 from './francesca-s2-burst2.json';
import francescaDotBleed from './francesca-dot-bleed.json';
import francescaErisAllyS2 from './francesca-eris-ally-s2.json';
import francescaErisAllyS1 from './francesca-eris-ally-s1-stack.json';
import francescaErisTalDmg from './francesca-eris-tal-dmg.json';
import francescaTalDmgNoncumul from './francesca-tal-dmg-noncumul.json';
import gnosisbethArsnova from './gnosisbeth-arsnova.json';
import gnosisbethScrapmetal from './gnosisbeth-scrapmetal.json';
import gnosisbethScrapmetalNoEE from './gnosisbeth-scrapmetal-noee.json';
import gnosisbethScrapmetalEffbuff from './gnosisbeth-scrapmetal-effbuff.json';
import francescaDotScrapmetal from './francesca-dot-scrapmetal.json';
import francescaDotScrapmetalAtkbuff from './francesca-dot-scrapmetal-atkbuff.json';
import gnosisbethArsnovaS1crit from './gnosisbeth-arsnova-s1-crit.json';
import gnosisbethArsnovaS1 from './gnosisbeth-arsnova-s1.json';
import francescaArsnova12S3 from './francesca-arsnova12-s3-crit.json';
import francescaArsnova9S3 from './francesca-arsnova9-s3-crit.json';
import francescaHarshnaNoChaos from './francesca-harshna-e-s3-crit-nochaos.json';
import francescaHarshnaReactor from './francesca-harshna-e-s3-crit-reactor.json';
import francescaHarshnaModule from './francesca-harshna-e-s3-crit-module.json';
import francescaHarshnaChaos from './francesca-harshna-e-s3-crit-chaos.json';
import tamamoSchwartzCr1S1 from './tamamo-schwartz-cr1-s1.json';
import viellaSchwartzCr1S1 from './viella-schwartz-cr1-s1.json';
import viellaSchwartzCr1S2 from './viella-schwartz-cr1-s2-crit.json';
import gnosisdahliaStellaVh10S1b1 from './gnosisdahlia-stella-vh10-s1b1-crit.json';
import gnosisdahliaStellaVh10S2 from './gnosisdahlia-stella-vh10-s2-crit.json';
import gnosisdahliaStellaVh10S3 from './gnosisdahlia-stella-vh10-s3-crit.json';
import tamamoStellaVh10S1 from './tamamo-stella-vh10-s1.json';
import viellaStellaVh10 from './viella-stella-vh10.json';
import francescaArsnova9NogearS2 from './francesca-arsnova9-nogear-s2-crit.json';
import francescaArsnova9NogearS1Pen from './francesca-arsnova9-nogear-s1-crit-pen.json';
import francescaArsnova9NogearS3 from './francesca-arsnova9-nogear-s3-crit.json';
import evaMeteosSingularityS1 from './eva-meteos-singularity-s1.json';
import dlambdaHarshnaBS1 from './dlambda-harshna-b-s1.json';
import dlambdaHarshnaCS1 from './dlambda-harshna-c-s1.json';
import dlambdaHarshnaDS1 from './dlambda-harshna-d-s1.json';
import dlambdaHarshnaES1 from './dlambda-harshna-e-s1.json';
import dlambdaHarshnaEplusS2 from './dlambda-harshna-eplus-s2.json';
import lambdaMeteosSingularityDa from './lambda-meteos-singularity-da.json';

export const FIXTURES: DamageFixture[] = [
  valentineRhona as DamageFixture,
  noaRhona as DamageFixture,
  noaChimera as DamageFixture,
  // Captures du 18/08/2026 (Sevih) — preuves des procs SKILL_START au
  // lanceur, de la dédup, du facteur total et des taux PREMIUM dans la fiche
  // (défactorisation sheet.ts : le « +60 DEF » des Caren était le terme
  // croisé trust × premiums, résolu le jour même).
  rhonaMeteos as DamageFixture,
  // Remesure 07/11/2026 (patch 1.11.601) : 2e S1 du même combat, 1 stack
  // Heavy Strike — le swap § 10.1 lit l'HP AVANT le buff de guilde.
  rhonaMeteosHeavyStrike as DamageFixture,
  carenMeteos as DamageFixture,
  carenAmadeus as DamageFixture,
  // 20/12/2026 — première mesure en Dimensional Singularity (rangs E à E++,
  // sans règle de rang) : au point près ; prouve la main de talisman premium.
  carenBelialS3 as DamageFixture,
  carenBelialS1 as DamageFixture,
  carenBelialS1b1 as DamageFixture,
  carenHarshnaS3 as DamageFixture,
  carenHarshnaS1 as DamageFixture,
  carenHarshnaS1b1 as DamageFixture,
  // Rangs D à C++ : réductions de dégâts directs du rang.
  carenHarshnaDS1 as DamageFixture,
  carenHarshnaDplusS3 as DamageFixture,
  carenHarshnaCS1 as DamageFixture,
  carenHarshnaCplusS1b1 as DamageFixture,
  // Demiurge Saeran transformée et seule contre Urd, rangs EX et EX+ : Personal
  // Gift, prismes, bonus +15, Punishment qui réduit le coup, buff sans icône
  // compté, DoT réduits par rang — attaques et tics au point près.
  saeranUrdExS1 as DamageFixture,
  saeranUrdExS3 as DamageFixture,
  saeranUrdExplusS1b2 as DamageFixture,
  saeranUrdExplusS1b2Crit as DamageFixture,
  // La même seule, rangs D++ et C+ : une contre-attaque compte le Punishment
  // qu'elle pose, puis son S1 les compte tous ; seul celui de 2 tours retire
  // 300 ‰.
  saeranUrdDplusplusCounter as DamageFixture,
  saeranUrdCplusS1Crit as DamageFixture,
  // En équipe, en contre-attaque : transformée en mourant, elle n'a pas
  // Absolute Music, porté par deux alliées (« l'équipe sauf moi »).
  saeranUrdTeamExCounter0303 as DamageFixture,
  saeranUrdTeamExCounter0326 as DamageFixture,
  saeranUrdTeamExplusCounter0411 as DamageFixture,
  // Skadi (attaque sur les PV) : PV de combat depuis la fiche, Chaos Module,
  // Rush posée par le S3 et bonus contre un boss de Singularity.
  skadiHarshnaS3 as DamageFixture,
  skadiHarshnaCplusplusS1 as DamageFixture,
  skadiHarshnaAS1 as DamageFixture,
  // La même après Gift Infusion : ses bonus d'équipe comptent deux fois.
  skadiInfusionS3 as DamageFixture,
  skadiInfusionBS1 as DamageFixture,
  skadiInfusionAS1 as DamageFixture,
  // Demiurge Luna avant et après transformation : ATK du boss lue par l'arme.
  // Ame contre Harshna (28/12/2026) : S1 seul ; S3 sous Sakura, Chiru (1 000 ‰),
  // sous Ume Ichirin (1 200 ‰), et sous Ume Ichirin animation passée (1 000 ‰).
  // Coup par coup, rangs du boss compris : `ame-singularity.test.ts`. Au point près.
  ameHarshnaES1 as DamageFixture,
  ameHarshnaES3Sakura as DamageFixture,
  ameHarshnaES3Ume as DamageFixture,
  ameHarshnaES3Skip as DamageFixture,
  // Demiurge Lambda contre Harshna (20/12/2026) : quatre S1 et une riposte du S2
  // d'affilée, du rang E au rang B. Coup par coup : `dlambda-singularity.test.ts`.
  dlambdaHarshnaES1 as DamageFixture,
  dlambdaHarshnaEplusS2 as DamageFixture,
  dlambdaHarshnaDS1 as DamageFixture,
  dlambdaHarshnaCS1 as DamageFixture,
  dlambdaHarshnaBS1 as DamageFixture,
  lunaES1 as DamageFixture,
  lunaES1Crit as DamageFixture,
  lunaEPlusS1 as DamageFixture,
  lunaDS1 as DamageFixture,
  // Captures du 19/08/2026 (Sevih) — compteurs § 9.1 : débuffs de la cible
  // validés à dd=1 (S2) et dd=3 (S3) chez Eris ; scaling vitesse du burst de
  // H. Dianne (le S2b1 ne lit PAS le compteur de buffs d'équipe).
  erisMeteosS2 as DamageFixture,
  erisMeteosS3 as DamageFixture,
  hdianneMeteos as DamageFixture,
  // H. Dianne SEULE en Dimensional Singularity (20/12/2026, deux boss, rangs
  // E à C++) : stat principale ATK du talisman en premium (`tm`), prismes,
  // Personal Gift. Le S3 compte les buffs vus (ot 2) plus ceux que Dianne se
  // pose au lancement (bonus +15 de Singularity, quirk 53 en avantage
  // d'élément) : 4 contre Harshna, 5 contre VI=E-11-A. Les poses du S3
  // lui-même (SKILL_FINISH) ne comptent pas. Remplacent les S3 du 19/08
  // contre Meteos, périmés par le patch du 20/11.
  hdianneHarshnaES1 as DamageFixture,
  hdianneHarshnaES3 as DamageFixture,
  hdianneHarshnaEplusS2b2 as DamageFixture,
  hdianneHarshnaDplusplusS1 as DamageFixture,
  hdianneVieES3 as DamageFixture,
  hdianneVieEplusplusS2b2 as DamageFixture,
  hdianneVieCplusplusS1 as DamageFixture,
  // S3 en ouverture (21/12/2026) : quirk 53 contre Chimera (Terre) ; contre
  // Urd, son +10 % par buff porté par l'attaquant lit les buffs vus (ob).
  hdianneChimeraES3 as DamageFixture,
  hdianneUrdES3 as DamageFixture,
  // Francesca (22/08/2026) — condition d'état TARGET_HAS_BUFF déclarée
  // (coche 2000015_3 : S3 exact AVEC, faux SANS) et étanchéité des callers
  // (la coche du S3 ne fuit pas sur le S2).
  francescaS3 as DamageFixture,
  francescaS2crit as DamageFixture,
  francescaS2 as DamageFixture,
  // Burst 2 du S2 (22/08/2026, capturé APRÈS le câblage par clip) — témoin
  // structurel § 8.1 : le burst joue le clip unique Skill_2_Upgrade (une
  // cascade de 1000 ‰) là où le S2 de base fait cascade(700) + cascade(300).
  francescaS2b2 as DamageFixture,
  // Premier tick de DoT mesuré in-game (22/08/2026) — valide CalcDamageDOT
  // (§ 11) de bout en bout : le Bleed de Francesca sur Ars Nova.
  francescaDotBleed as DamageFixture,
  // Buffs d'ALLIÉS (23/08/2026) — Eris déclarée alliée de Francesca : les
  // premiums d'équipe (EE + skill_8) tombent par le canal buff (S2 exact),
  // et 1 S2 d'Eris = 1 stack déclaré du +20 % Strikers (S1 exact) — la
  // sémantique MY_TEAM_ATTACKER = classe, la valeur additive § 9.1 et le
  // pas-de-défactorisation des premiums d'alliés sont prouvés d'un coup.
  francescaErisAllyS2 as DamageFixture,
  francescaErisAllyS1 as DamageFixture,
  // Talismans d'ÉQUIPE (24/08/2026) — la main DMG d'Eris alliée atteint
  // Francesca par le canal buff (S1 exact, fiche à damage_boost 0 → combat
  // 120 ‰), et deux alliés portant la MÊME main ne se cumulent PAS (seule
  // la plus forte compte — un cumul aurait calculé trop haut).
  francescaErisTalDmg as DamageFixture,
  francescaTalDmgNoncumul as DamageFixture,
  // Gnosis Beth (24/08/2026, Beth nue sauf EE, seule, avant le 1er tour du
  // boss) — CINQ zéros qui verrouillent trois mécaniques : le tick custom
  // d'Eternal Bleeding (Effectiveness × 700 %, flat) est boosté par les
  // ENHANCE posés sur la cible (trans_8 +50 % dès la transcendance 4★, EE
  // +50 % contre les boss — la capture SANS EE à × 1,5 discrimine : sans
  // elle, « 2 poses × 1,0 » et « 1 pose × 2,0 » sont indiscernables) ; les
  // poses multiples d'un même skill ne cumulent JAMAIS le tick ; et les
  // passifs de BOSS à condition TARGET_ELEMENT (Ars Nova : +300 EQUAL − 450
  // « attaquant lumière » = net −150 § 9.2 — le témoin Scrap Metal, boss
  // terre sans ces lignes, est exact sans elles).
  gnosisbethArsnova as DamageFixture,
  gnosisbethScrapmetal as DamageFixture,
  gnosisbethScrapmetalNoEE as DamageFixture,
  // L'expérience LIVE (24/08/2026) : Sterope buffe +100 % EFF ENTRE la pose
  // et le tick suivant → 1995 → 3990. Prouve que la stat du tick est lue EN
  // DIRECT (pas capturée à la pose) ET que le buff multiplie la fiche
  // COMPLÈTE, main de talisman incluse (stat d'ITEM, pas un premium
  // défactorisé — 190 × 2 = 380 tout rond).
  gnosisbethScrapmetalEffbuff as DamageFixture,
  // Le protocole live rejoué sur un DoT à formule DÉFENSE (24/08/2026) :
  // Bleed de Francesca vs Scrap Metal, tick 771 sans buff (CalcDamageDOT
  // def + DMG_REDUCE validé hors raid) puis 1110 après ATK +30 % / pierce
  // +300 — le « live » vaut pour toute la jump table, la PÉNÉTRATION du
  // poseur est lue au tick, et l'assiette § 16.1 exige le taux premium du
  // nœud de quirk 101 (Striker +150 ‰, BT_STAT_PREMIUM) : la mesure qui a
  // sorti ces nœuds du filtre UI « déjà dans la fiche ».
  francescaDotScrapmetal as DamageFixture,
  francescaDotScrapmetalAtkbuff as DamageFixture,
  // Recaptures stage 7 (Sevih, 25/08/2026) : S1 crit et non-crit de Gnosis
  // Beth vs Ars Nova, avec l'AFFINITÉ déclarée à 100 — remplacent la vieille
  // capture à +2,27 % supprimée, dont le z portait affinité 0 (la cause du
  // delta, pas le moteur). Le stamp 1.4.14 vient d'ENGINE_GAME_VERSION pas
  // encore bumpée dans l'UI au moment du ⧉ (bump 1.4.15 le jour même).
  gnosisbethArsnovaS1crit as DamageFixture,
  gnosisbethArsnovaS1 as DamageFixture,
  // Francesca seule (21/12/2026), saisie complète : EE +0, affinité 100,
  // arbre de quirks complet, talisman ATK +10. Ars Nova 9 et 12, puis
  // Harshna de Singularity sans Chaos, Reactor seul, Module seul et les deux :
  // prismes niveau 3, option du Module à 25 % sur l'ultime (le texte anglais
  // du jeu dit 15 %), pas de ×1,5 de chaîne dans les dégâts. Au point près.
  francescaArsnova12S3 as DamageFixture,
  francescaArsnova9S3 as DamageFixture,
  francescaHarshnaNoChaos as DamageFixture,
  francescaHarshnaReactor as DamageFixture,
  francescaHarshnaModule as DamageFixture,
  francescaHarshnaChaos as DamageFixture,
  // Même saisie, Ars Nova 9 sans arme ni accessoire (21/12/2026) : S2, S1 sous
  // le buff Pen du S2, tics avec et sans Pen, S3 sur cible qui saigne. La
  // détonation qui suit (8 800 aux PV) vaut tic × tours restants de chaque Bleed.
  francescaArsnova9NogearS2 as DamageFixture,
  francescaArsnova9NogearS1Pen as DamageFixture,
  francescaArsnova9NogearS3 as DamageFixture,
  // Chaos Rift tier 1 (22/12/2026), Viella et Tamamo contre Schattenmeister
  // Schwartz : la réduction du tier (2 000 ‰) s'additionne aux bonus du coup,
  // critique compris. Au point près ; le plancher de 300 ‰ n'est pas atteint.
  viellaSchwartzCr1S2 as DamageFixture,
  viellaSchwartzCr1S1 as DamageFixture,
  tamamoSchwartzCr1S1 as DamageFixture,
  // Very Hard 10-5 (22/12/2026), contre Stella : la réduction de la zone 10
  // (4 000 ‰) s'additionne aux bonus du coup. Dahlia la mesure hors plancher,
  // en critique ; Viella et Tamamo mesurent le plancher de 300 ‰. Il
  // s'applique après le bonus critique : S2 de Viella, 201 en normal et en crit.
  gnosisdahliaStellaVh10S2 as DamageFixture,
  gnosisdahliaStellaVh10S3 as DamageFixture,
  gnosisdahliaStellaVh10S1b1 as DamageFixture,
  viellaStellaVh10 as DamageFixture,
  tamamoStellaVh10S1 as DamageFixture,
  // Dual Attack (26/12/2026) : le S1 d'Eva appelle Lambda, contre Meteos en
  // Dimensional Singularity. Facteur du niveau 5 de Chain Passive, Barrière de
  // Lambda déclarée (+100 % contre Meteos). Au point près.
  evaMeteosSingularityS1 as DamageFixture,
  lambdaMeteosSingularityDa as DamageFixture,
];
