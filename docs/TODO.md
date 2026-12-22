# TODO

> Le « à faire » uniquement. Le « fait », son contexte et les notes vont dans
> [DONE.md](./DONE.md) ; une section vidée est retirée.

---

## 🔎 Revues d'octobre (tri du 15/10)

Les revues de la logique du site et de la génération de données (09-12/10)
ont été confrontées au code du 15/10 : tout est encore présent. Le détail,
les preuves et les décisions vivent dans le tri consolidé de sevih-tool
(`docs/revue/tri-2026-10-15.md`). Lots proposés, dans l'ordre :

- [ ] **Contrat solver — ce qui reste après la 1.11.0/1.11.1 de gear-solver
      (19-20/10)** : tout ce que le tri du 15/10 listait est publié (L1,
      C1, O5, M2 `statsByTier`, `combatEffects`, `corePassiveByFusion`,
      `stat-keys.json` lu par G30). Reste (M3, le passif d'EE
      de Fatal, est lu et testé par gear-solver depuis G35) : (b) nombre de stacks de
      `BT_STACK_STAT` dans le calculateur (plus tard). Les deux latents (c)
      sont FAITS (A80, 25/10).

- [x] Guides : `heroes-growth/labels.ts` nomme le Hypnotic Frog Hall autrement en jp/kr/zh/es (« 催眠カエルホール », « 최면 개구리 홀 », « 催眠青蛙大厅 », es en anglais) ; aligner sur les noms officiels du `lockScreenName` comme `daily-stamina` et la FAQ (relecture A90, 17/11). Clos le 13/12 (série guides 1312a) : 催眠カエルの殿堂 / 최면 개구리의 전당 / 催眠青蛙殿堂 (SYS_GOLD_DUNGEON) dans heroes-growth ; es « Salón de Ranas Hipnóticas » partout (heroes-growth, daily-stamina, FAQ, locale es).

- [x] Liste des héros : le filtre « Damage scaling » (B70) lit les textes EN des skills alors que `data/generated/damage-scaling.json` porte déjà `attackStat` (mécanique `BT_SWAP_STAT_ATTACK`, `lib/kit-scaling.ts`), concordance exacte le 18/11 ; brancher le filtre sur `attackStat` ou ajouter un test de concordance texte / structuré pour qu'un nouveau kit rédigé autrement ne passe pas entre les deux (relecture B70). Clos le 13/12 : le filtre lit `attackStat` par `characterScaling` (`src/lib/data/damage-scaling.ts`) ; test de concordance avec les textes gardé comme alarme jusqu'au retrait de `damageScaling` de characters-list.json par datagen, aucun écart sur les données promues (ATK 113, HP 12, DEF 7).

- [x] Guides, vus à la relecture F31 (18/11) : le guide Stats (`sf_set2`) donne 12 % au Speed Set 2 pièces alors que `sets.json` porte 13 % + 12 % au palier amélioré ; la Beginner FAQ (`skywardTowerLine`) écrit « 昇天の塔 / 승천의 탑 / 升天之塔 » au lieu des noms du jeu « 飛天の塔 / 비천의 탑 / 飞天之塔 » ; `src/components/home/BeginnerGuides.tsx` ne liste pas le nouveau guide Terminology. Clos le 13/12 (série guides 1312a) : `sf_set2` / `sf_set4` lisent `{V/speed-set-2p-upgraded-percent}` (13 %, au T4) et `{V/speed-set-4p-percent}` (25 %), texte validé par sevih ; 飛天の塔 / 비천의 탑 / 飞天之塔 partout (FAQ, ether-income, unlock-content, service-transfer) ; Terminology en 6e entrée de BeginnerGuides.

- [x] Guides, vus à la relecture F32 (18/11 ; `rolesIntro` réglé le 29/11 par la refonte du guide) : Heroes Growth (`skillUpgradeDesc1`) dit « Skill Books » au lieu de « Skill Manual » ; le Start Dash a deux noms jp/kr/zh entre la Beginner FAQ et Banners & Mileage ; les guides disent « 募集 / 모집 » pour le Recruit quand le jeu dit « スカウト / 영입 » ; Daily Stamina titre « スタミナ / 스태미나 / 体力 » quand l'objet s'appelle « 活力 / 행동력 / 行动力 ». Clos le 13/12 (série guides 1312a), tout traité : Skill Manuals (en/fr, validé par sevih) et スキル教本 / 스킬 교본 / 技能教材 ; Start Dash 選抜スカウト / 선별 동료 영입 / 甄选招募 (SYS_RECRUIT_TITLE_SELECTION) ; スカウト / 영입 et noms de bannière du jeu (10回スカウト, デミウルゴススカウト…), simulateur de tirage compris ; 活力 / 행동력 / 行动力 (SYS_STAMINA).

- [x] Guild Raid Planetary Control Unit, version `2026-11` (lot B74, 20/11) : contrôle visuel sur le dev, que l'agent ne pouvait pas lancer. Ouvrir `/en/guides/guild-raid/planetary-control-unit` : la 2026-11 s'ouvre par défaut et le sélecteur propose 2026-02 puis 2025-08 (bandeau « ancienne version ») ; onglets Phase 1 (deux sous-boss, geas, équipes, vidéos) et Phase 2 (quatre équipes) ; « Plan de jeu » de la Burn Team trié Akari 294, Maxie 276, Roxie 263, Vlada 126, sans file ATB, et la phrase « Lots of flexibility… » en paragraphe normal sous le plan ; Burn Team (Revenge) triée Akari 294, Roxie 257, Maxie 229, Vlada 95 avec sa note de pied ; Solo Ember et Mero + Claire sans vitesse (ordre d'écriture) ; vidéos et auteurs ; une langue jp ou zh pour la casse.

- [x] Guild Raids Frost Legion 2026-09, Madman Laboratory 2026-04 et Prevent World Alteration 2026-06 remis au gabarit de Dignity (lot B75, 20/11) : contrôle visuel sur le dev, que l'agent ne pouvait pas lancer. Frost (`/en/guides/guild-raid/frost-legion`), Phase 2, Solo Ember : « Plan de jeu » Liselotte puis Ember, les huit notes de la stratégie du tour 1 sous Liselotte, puis la prose (palier 10+, sacrifices, charms). Madman (`/en/guides/guild-raid/madman-laboratory`) : badge `SC_Buff_Revenge` sur Revenge Mage Team et Earth sur Ryu Revenge Team ; Revenge Mage triée Viella, Kuro, Demiurge Luna, Maxwell, sans file ATB, « Boss acts between… » en paragraphe ; Ryu Revenge triée Charlotte, Ryu Lion, Core Fusion Notia, Pesketh, « Boss acts before {P/Charlotte} on turn 1 » sous Charlotte. Prevent (`/en/guides/guild-raid/prevent-world-alteration`) : rendu inchangé attendu. Vidéos et auteurs, et une langue jp ou zh.

- [x] Guild Raids éditables dans quick (lot F33, 20/11) : contrôle à l'écran, que l'agent n'a fait que par captures (`shot.mjs`, lecture seule). Dans quick, Guides, Guild Raid : ouvrir un raid (Frost Legion, version 2026-09), Phase 2, retoucher un build (une stat, une pièce d'équipement par « ＋ ») et un geas, « Traduire », « Enregistrer », lire le commit `chore(guides): guild-raid/frost-legion` (seul `main.json` de la version et `meta.json` re-daté doivent bouger), puis voir le rendu sur le site. Vérifier aussi une version à l'ancien format (Planetary Control Unit 2026-02 : bandeau, aucune saisie) et « ＋ version » (clé du mois, copie d'une version au gabarit).

- [x] Progress tracker, liens de guide et fiche du boss en cours (lot B76, 21/11) : contrôle à l'écran, que l'agent ne pouvait pas lancer. Sur `/en/tools/progress-tracker` (et une autre langue) : la fiche du guild raid (boss principal de Planetary Control Unit, jusqu'au 27/11) et son livre qui ouvre l'onglet Phase 2 ; la fiche Dimensional Singularity un jour de buff (21/11, 22/11 ou dès le 25/11) avec la pastille EX et son infobulle ; la fiche Joint Challenge du 01/12 au 08/12 ; la fiche World Boss à la prochaine saison livrée ; les cinq nouveaux liens (Skyward Tower Very Hard 20F, Irregular Queen, Mutated Wyvre, Iron Stretcher, Blockbuster) ; un clic sur la fiche fait +1 comme la ligne ; à 360 px de large, aucune ligne ne déborde.

- [x] Guides Dimensional Singularity, galerie vidéo par boss × EX Buff (lot C29, 24/11) : contrôle visuel desktop et mobile sur le dev, que l'agent ne pouvait pas lancer. Ouvrir un guide DS dont le boss est de la semaine affichée (`/en/guides/dimensional-singularity/<slug>`, et une autre langue) : la carte active en tête, cerclée, étiquetée « Active this week · Today » (ou « Next rotation · <jour> » en phase de récompense) ; les cartes sans vidéo « No video yet » ; après avoir posé une ou deux vidéos dans quick (Guides › Dimensional Singularity › un boss › Vidéos), la miniature, le titre, l'auteur, « 2 videos » sur une carte qui en a plusieurs, un clic sur une carte qui change le lecteur (un seul lecteur, onglets s'il y a plusieurs vidéos) ; sous la galerie, « Before the EX Buff » avec les vidéos d'avant le 20/11 ; à 360 px, une carte par rangée, rien ne déborde. Dans quick : la couverture au-dessus de la table des guides DS, et ses boutons qui ouvrent le guide sur Vidéos.

## 🧰 Outil quick

- [x] **« Relancer quick » — reste à essayer sur le FIXE (lot B72)** : validé
      sur le portable le 20/11. Sur le fixe (Windows, `launch.cmd`) : la
      console reste ouverte, affiche « quick a ete relance : il continue dans
      cette fenetre. », les lignes du nouveau quick s'y écrivent, la fermer
      l'arrête toujours, et « Quitter » ensuite ferme la fenêtre sans `pause`.
      Depuis l'autre PC (`https://quick.outerpedia.local`) : même bouton, même
      retour.

- [x] **Tier list maker — canon de partage append-only** : `buildCanon`
      trie par id numérique (fusions après, A84 du 30/10) ; un NOUVEAU héros
      2000xxx ou costume 2010xxx s'insère devant Eliza (2700035), 2700019 et
      le bloc fusion, et décale leur index dans les liens `?z=` déjà
      partagés. Protection possible : une liste versionnée des clés (ordre
      figé, nouveaux items ajoutés en queue), à faire avant le prochain héros.
      Clos le 13/12 : `tier-list-maker/canon-order.json` fige l'ordre du jour
      (244 persos, 132 EE, 235 boss) ; `canon-order.test.ts` relit deux liens
      d'avant le gel, vérifie qu'un ajout ne décale rien et exige que tout
      item des données soit dans la liste (il dit quoi ajouter en queue).

- [x] **« Extraction » › versionnage — contrôles à l'écran (lot F22)** : le
      banc ne clique pas, et RIEN n'a été figé (`POST /api/extractor/freeze`
      n'est pas dans `READ_ONLY_POSTS`) ; ses refus sont testés. Relancer
      quick d'abord (Ctrl-C puis `pnpm quick` : deux routes nouvelles). Au
      prochain boss de Joint Challenge ou de World Boss qui CHANGE dans le
      jeu, AVANT de créer la version nouvelle de son guide : (1) sa fiche
      (Données › Extraction › Monstres › « Fiche ») montre l'ordre « 1. Figer
      l'état actuel », « 2. Intégrer l'extraction » à la place de
      « Ré-intégrer » ; le bloc « Versions » dit combien de guides le
      désignent encore en live. (2) « 1. Figer » : le PLAN se lit — la clé
      `<id>@<n>`, le commit de HEAD et sa date, les versions du guide qui
      seront épinglées (TOUTES celles encore en live, la plus récente
      comprise : c'est pour ça qu'on fige avant « ＋ version »), et sous
      « Laissés en live » le `bossId` du guide versionné, « jamais épinglé ».
      (3) Une note, « Figer » → UN commit
      `chore(monsters): <nom> (<id>) fige en v<n>, <k> guides re-epingles`
      qui porte l'archive `data/generated/monster-archive/<id>@<n>.json`, le
      `config.json` épinglé de chaque version et le `meta.json` re-daté (à
      lire avec git show --stat HEAD) ; le rapport reste sous le plan,
      l'archive apparaît dans la liste avec « épinglée par … ». (4) Dans
      Guides › le guide › Combat : le badge « épinglé · v1 » et
      « dépingler » (le contrôle 4 du lot F18, enfin jouable). (5) Retour à
      la fiche : l'ordre a disparu, « Ré-intégrer » est revenu → l'intégrer.
      (6) Après « Pousser » et le déploiement : l'ancienne version du guide
      montre le boss de l'archive, la nouvelle le live. Aussi : (7) la fiche
      de Prototype EX-78 (`#extractor/monster/4548161`) dit son archive du
      11/08 « orpheline » ; (8) le menu de l'admin n'a plus de groupe
      « Extractor ». (9) Lot A35 — après « Promouvoir » dans Patch, AVANT
      de committer la promotion : la fiche du boss changé montre « 1. Figer
      l'état actuel », « 2. Committer la promotion (Patch) » ; le plan porte
      la ligne ambre « Le disque diffère de HEAD pour ce monstre (…) —
      l'archive figera l'état committé, <sha> du <date> », « Figer » est
      actif, le journal redit la ligne avant l'archive, et
      git show --stat HEAD ne porte que l'archive et les guides (la
      promotion reste à committer, dans Patch).
- [x] **« Fiche perso » › Pros / Cons et Synergies — contrôles à l'écran
      (lot B42)** : le banc ne clique pas, aucun enregistrement réel n'a été
      joué et « Traduire » n'a jamais été appelé avec des clés. Relancer quick
      d'abord (Ctrl-C puis `pnpm quick` : une route nouvelle, et l'état de la
      fiche sert les langues — sans ça la fiche dit « quick lancé avant ce
      code »). (1) Un perso, sous-onglet Pros / Cons (la forme F24 : une carte
      par colonne, le rendu du site en tête, UN texte anglais une ligne = un
      pro, les traductions ligne à ligne) : saisir trois pros, un avec un tag
      `{B/…}` — le rendu suit la frappe, l'aperçu arrive après 400 ms, icône
      et nom de l'effet ; changer la langue « Aperçu » de la savebar ;
      réordonner deux pros dans le texte, en effacer un au milieu (A47 : les
      traductions suivent leur ligne, dans les textarea des langues aussi ;
      sous l'anglais, en ambre, « 1 traduction orpheline retranchée ») ;
      « Enregistrer », vérifier le fichier : l'ordre du texte, chaque ligne
      avec SES traductions, celles de la ligne effacée parties. Une
      traduction de trop (une ligne de
      plus que l'anglais dans une langue) : ambre sous la textarea, « 1
      erreur » dans la savebar, rien ne part. (2) Un tag faux (`{B/Foo}`) :
      rouge dans le rendu ; « Enregistrer » — attendu : refus sur le rang
      (rouge dans le rendu, « Pro 3 : … » sous le texte), carte cerclée, rien
      d'écrit ; le corriger, enregistrer. (3) « Traduire » avec les clés : les
      lignes périmées ou pas encore traduites se posent dans les cinq langues
      (elles ÉCRASENT les leurs ; une ligne traduite partout et à jour ne
      repart pas), « Traductions » se déplie, à relire ; « à retraduire »
      après une retouche de l'anglais.
      (4) Synergies : « ＋ groupe », « ＋ héros » (deux héros dans le picker,
      « Valider »), une raison, « Enregistrer » → UN commit
      `chore(characters): <perso>` ; un groupe sans héros est refusé. (5) Le
      diff du commit : seules les lignes touchées bougent dans
      `data/curated/characters.json`. (6) Après « Pousser » et le déploiement :
      la fiche du perso sur le site, sections Pros / Cons et Synergies. À
      juger : « Traduire » de Pros / Cons posé sous les deux cartes ; le
      rendu du site AU-DESSUS du texte (F24 : Sevih a dit « au-dessus ou en
      dessous ») ; les
      textarea de deux lignes des Synergies ; faut-il une saisie assistée des
      tags (les `refs` sont servis, la page ne les lit pas encore) ?
- [x] **Vidéos dans la fiche et dans le guide — contrôles à l'écran (lot
      B48)** : le banc ne clique pas, et ni YouTube ni un enregistrement réel
      n'ont été joués (clé vidée au banc, quota). Relancer quick AVEC la clé
      (`.env.local`), puis : (1) le groupe Publication n'a plus « Vidéos »,
      la pastille YouTube de l'en-tête est verte. (2) Fiche perso › Fiche
      d'un perso sans vidéo : « Chercher sur la chaîne officielle » sur son
      nom → CINQ candidats au plus, avec leur miniature ; « choisir » pose
      l'id, « ＋ vidéo » l'ajoute en fin de liste (filet accent, « 1
      changement ») — rien n'est committé à ce stade. (3) La même par URL
      collée (`https://youtu.be/…`) sur un autre perso ; une URL déjà dans la
      liste → « déjà dans la liste », sous le formulaire. « Enregistrer » →
      UN commit `chore(characters): <perso>` dont `git show --stat` porte
      `data/curated/characters.json` ET `data/generated/video-meta.json` (la
      date de la vidéo y est entrée). (4) ✕ sur une vidéo, « Enregistrer » :
      la clé `videos` suit, et l'id quitte `video-meta.json` s'il n'est plus
      cité nulle part. (5) Guides › un joint challenge › une version
      ANCIENNE › Vidéos : ajouter par URL avec un « Libellé d'onglet »,
      « Enregistrer » → UN commit `chore(guides): <cat>/<slug>` qui porte le
      `versions/<clé>/config.json` de CETTE version et `video-meta.json` ;
      la version récente n'a pas bougé. (6) Après « Pousser » et le
      déploiement : la vidéo sur la page du perso et sur celle du guide
      (l'onglet du libellé). À juger aussi : la carte Vidéos en pleine
      largeur avec ses miniatures de 120 px — pas trop haute sur un perso à
      quatre ou cinq vidéos ?

## 📖 Guides : faits du jeu lus dans les tables

- [x] **Conditions de déblocage par le tag `{U/ContentType}`** (sevih,
      12/12 ; clos le 13/12) : le tag lit `data/generated/unlock-content.json`
      et rend le stage plus son titre officiel. Les trois mentions de la Chaos
      Rift (beginner-faq, gear, encart de `guide-categories.ts`) l'emploient
      depuis le 13/12 (sevih : une coquille acceptée jusqu'au patch corrigé, le
      802 rend encore S1H-10-5). Au build du patch corrigé, vérifier que
      `CHAOS_RIFT` passe à S1H-1-5 (R-080) : vérifié au patch du 22/12.

- [x] **Autres faits chiffrés tirés des tables** (sevih, 12/12 ; clos le
      13/12) : tag `{V/clé}` (50 clés, `src/lib/data/game-values.ts`), tables
      datagen promues (`game-config.json`, `ether-income.json`,
      `stamina-costs.json`, `hero-growth.json`, `equipment/enhance.json`),
      textes des guides passés aux tags. Seuls 4/4/3/3 et 4/4/3/2 restent
      tapés dans le guide gear (résumés de récompenses fixes, pas une règle du
      jeu). Nom fr du mode : « Histoire d'origine » (R-083, R-084).

- [ ] **Very Hard 10-5 (Stella) : guide repoussé** (sevih, 15/12) : le texte
      d'« Element of Chaos (Light) » dit « +50 % des héros Dark, −100 % contre
      eux », mais BuffTemplet conditionne les deux buffs
      (`very_hard_common_7_5`, `very_hard_common_5_5`) sur la valeur 3 = Light ;
      même inversion pour les boss Dark (`…_7_4`, `…_5_4`, valeur 4 = Dark :
      7-5 Shadow of the Archdemon, 9-5 Leo). Fire, Water et Earth concordent.
      En jeu, Stella frappe nettement plus fort les héros Dark (sevih). Signalé
      aux devs du jeu. Selon leur réponse (ou le patch) : rédiger le 10-5,
      revoir l'équipe des 7-5 et 9-5 (mono Light aujourd'hui) et les intros des
      trois guides.

## 🔧 gear-solver

- [x] **Presets du jeu — sets dans « Optimize preset → »** (sevih, 13/12 ; publié en 2.5.0) :
      choisir les sets imposés, ceux de la tenue actuelle cochés par défaut
      (sets libres depuis G47). Figer des emplacements : non, le verrou par
      preset suffit (sevih, 13/12). Tout le reste est fait (vérifié le 13/12
      sur de2311f) : réservations de la Worklist dans le pool de gemmes d'EE
      (G53), filtres et priorités du Builder en localStorage (G92),
      « Optimize preset → » (G47), pièces des autres presets écartées et
      verrou par preset (G57).
- [x] **Suivi en direct — restes (vus par G44)** : tout est fait (vérifié le
      13/12 sur de2311f) : nom et main de la Worklist lus dans le snapshot
      courant, pièce disparue dite « gone », PresetList vidé dès le retrait
      (G54) ; vente et verrou suivis (G59, plugin 0.5.0) ; dissolution pliée
      depuis la requête (G61, plugin 0.5.1), essayée sur le fixe le 28/10.

## 🧪 À jouer au prochain patch

- [ ] **Rapport des effets de portrait (lot F12)** : au premier patch qui
      apporte un effet, contrôler la dernière ligne du refresh (« ◆ Portraits
      animés — à lire ») — l'effet y est nommé avec ses porteurs, « servi tel
      quel » ou « en attente : … » ; puis `/dev/AnimatedPortrait`, où il a
      sa section générée, et le confronter au jeu. Les trois cas et quoi
      faire : entrée DONE du lot F12 (05/10).
