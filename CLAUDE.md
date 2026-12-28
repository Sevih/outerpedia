# Claude Code — Instructions (outerpedia)

Jeu : **Outerplane**. Wiki communautaire — le code de [outerpedia.com](https://outerpedia.com).

## Règles critiques

- Répondre en **français** ; identifiants de code en **anglais**, **commentaires en français** (pratique constatée de tout le codebase, règle alignée le 2026-07-14).
- Ne pas créer de fichiers sans nécessité — préférer éditer l'existant.
- Penser **responsive desktop + mobile** dès le départ.
- Respecter [CONVENTIONS.md](./CONVENTIONS.md) (commits, i18n, style, données).
- **Ne jamais lancer `pnpm dev`** : c'est Sevih qui tient le serveur de dev, et
  la commande déclenche un refresh complet des données du jeu.

## Contexte projet

- Le site est en production ; le suivi vit dans [docs/TODO.md](./docs/TODO.md)
  (le « à faire ») et [docs/DONE.md](./docs/DONE.md) (le journal du fait). Un
  item traité migre de l'un à l'autre **dans le commit qui le traite**.
- Le repo est **autonome** : l'ancien dépôt `outerpediaV2`, dont ce projet a
  repris le contenu, est archivé et n'est plus ni source ni référence
  (migration close le 2026-07-22).

## Shell

- **PowerShell** sous Windows (Bash disponible en secondaire) — pas de syntaxe
  CMD (`>nul`, `chcp`).
- Python = `python` (outillage local d'extraction seulement, cf. ci-dessous).
- **pnpm uniquement** — pas de `package-lock.json` dans ce repo, `npm install`
  y échoue.

## Les verbes

- `pnpm dev` — clean (`.next`) → refresh des données (`scripts/dev-refresh.ts`) →
  `next dev`. pnpm met `node_modules` à jour de lui-même quand le lockfile a
  bougé ; `pnpm dev:clean` le supprime et réinstalle tout, à la demande. À chaque patch du jeu, ce refresh, la promotion et le commit
  des données se lancent désormais de quick, section « Patch ».
- `pnpm quick` — l'outil de tous les jours (`scripts/quick/`, icône posée par
  `pnpm quick:install` sur le poste courant : `.desktop` sous Linux, menu
  Démarrer sous Windows) : code promo, 4-comic, vidéo, rangs, gear reco,
  message Discord posté par le bot. Six gestes, une page, pas de Next ni de refresh. **Ne pas
  le lancer non plus** — il ouvre un navigateur, publie sur R2 et poste sur
  Discord ; c'est Sevih qui s'en sert.
- `pnpm commit` — publication guidée : contrôles (format/lint/typecheck/test) →
  bump de version → images R2 → commit + push (`scripts/commit.ts`).
- `pnpm build` — le build prod, **réservé à la CI** (un build local casse les
  types du dev, cf. datagen/README).

## Build & données

- Le **build ne doit jamais dépendre de python** : il consomme des données déjà
  générées et committées. La génération est du **TypeScript** (`datagen/`,
  locale, séparée du build) — voir [datagen/README.md](./datagen/README.md).
  Exception python : quelques scripts d'extraction, tous locaux et hors build,
  listés dans [datagen/README.md](./datagen/README.md) § « Exception assumée :
  l'outillage Python ».
- Ne jamais éditer `data/generated/` à la main : c'est une sortie de pipeline.
  Les décisions humaines vont dans `data/curated/`.

## Architecture

- Routing : pas de `middleware.ts` (voir la stratégie de proxy du projet).
- Le panneau `/admin` a quitté le site (2026-10-13) : quick est le seul outil,
  et `src/lib/admin/` est la logique de curation qu'il appelle. Les pages
  `/dev/*` restent **dev-only** : fichiers `.dev.tsx`/`.dev.ts` absents du
  build de prod, la route d'API doublée d'un garde `IS_DEV`. Ne pas retirer
  l'un des deux.
- Mettre à jour la navigation centrale quand on ajoute des pages.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
