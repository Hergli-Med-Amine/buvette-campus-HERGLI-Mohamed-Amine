# BuvetteCampus

Application de la cafétéria du campus, utilisée pour l'examen du module Qualité logicielle et tests automatisés. La spécification est dans `SPECIFICATION.md`.

## Démarrer

```bash
docker compose up -d db     # la base PostgreSQL
npm install
npm start                   # http://localhost:3000
```

## Commandes

| Commande | Rôle |
| --- | --- |
| `npm test` | tests unitaires et d'intégration (Jest) |
| `npm run test:coverage` | idem, avec la couverture |
| `npm run lint` | analyse statique (ESLint) |
| `npm run e2e` | tests de bout en bout dans le navigateur (Playwright) |

## Tout lancer dans Docker (rien d'installé sur le poste)

```bash
docker compose up -d db
docker compose run --rm install                       # une fois : npm ci, sans scripts d'installation
docker compose run --rm dev npm run lint
docker compose run --rm dev npm run test:coverage     # unitaires + intégration (vraie base)
docker compose run --rm dev npm run e2e               # navigateur (Chromium)
docker compose --profile app up -d app                # application sur http://localhost:3000
```

Sécurité : seul le service `install` accède à Internet (il ne fait que télécharger les paquets
du `package-lock.json`, `.npmrc` interdit les scripts d'installation). Les services `dev` et `app`,
qui exécutent le code des dépendances, tournent sans root ni capacités Linux, avec le projet et
`node_modules` en lecture seule ; `dev` n'a aucun accès à Internet. Seuls `coverage/`, `reports/`,
`test-results/` et `playwright-report/` sont inscriptibles.

Les tests d'intégration utilisent la base de `DATABASE_URL` ; sans cette variable, ils démarrent
un conteneur PostgreSQL avec Testcontainers. Le pipeline GitHub Actions (`.github/workflows/ci.yml`)
enchaîne lint, tests Jest avec PostgreSQL, puis tests Playwright.

## Dossiers

- `src/domain` : calcul du total et texte du reçu
- `src/cafeteria` : le service (règles de gestion) et l'accès à la base
- `public` : la page web
- `tests/unit`, `tests/integration`, `tests/e2e` : vos tests

À chaque démarrage, l'application recrée la base avec le menu de départ : les données ne sont pas conservées d'un `npm start` à l'autre.
