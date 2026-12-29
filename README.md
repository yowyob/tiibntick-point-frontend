# TiiBnTick — Point relais (frontend)

Espace du **point relais** de la plateforme TiiBnTick : recevoir les colis des livreurs, les garder, les remettre avec un
code. Next 14 (app router) / React 18 / Tailwind 4, Motion (`framer-motion`) pour les animations. Port local : **3030**.

- **Site public** : landing animée (cycle d'un colis, d'une candidature, d'un point ; simulateur de frais), recherche de
  points relais autour d'une position (carte + liste), fiche d'un point, candidature en 4 étapes, pages légales.
- **Espace gestionnaire** (`/rp-manager`) : mes points, colis en stock, colis attendus, horaires, frais, dépôt et remise d'un
  colis. Toutes les données viennent du Core TiiBnTick (`/api/v1/gofp/relay-point-profiles/mine`, `mine/all`,
  `mine/expected-parcels`, `mine/opening-hours`, `/api/relay-deposits/**`) ; rien n'est gardé en mémoire dans l'application.
- **Un propriétaire = un espace Kernel** (D-225) : l'organisation est son réseau, chaque point relais est une agence. Le
  sélecteur « Changer d'organisation » (grille d'applications) bascule de point sans se reconnecter.

## Lancer

```bash
cp .env.example .env.local   # renseigner KERNEL_CLIENT_ID / KERNEL_CLIENT_API_KEY, voir docs/SSO-YOWAUTH.md
npm install
npm run dev                  # http://localhost:3030
npm test                     # vitest : SSO + relais BFF
npx tsc --noEmit -p . && npm run build
```

## Connexion

Uniquement **Yowyob One ID** (OAuth 2.0 code + PKCE), voir [docs/SSO-YOWAUTH.md](docs/SSO-YOWAUTH.md). Pas de mot de passe
dans l'application, aucune clé ni jeton dans le navigateur (variables lues côté serveur seulement). Le bouton
**Changer de compte** révoque la session One ID puis ouvre le portail sur le choix du compte.

## Cartographie

Le navigateur n'appelle jamais un fournisseur de cartes : tout passe par le relais `src/app/api/maps/[...path]/route.ts`
vers les services cartographiques (MAAS) du Core, avec le jeton de la personne connectée (D-226/D-227).

| Besoin | Où | Source |
|---|---|---|
| Fond de carte, tuiles, glyphes | `src/components/MapView.tsx` (MapLibre GL) | MAAS via le relais ; sans jeton (visiteur anonyme) ou si MAAS ne répond pas : fond neutre + points, message lisible |
| Recherche d'adresse (autocomplétion), position → adresse | `src/services/maps.ts`, `src/components/PlaceSearch.tsx` | MAAS via le relais |
| Points relais autour de moi, distance triée | `GET /api/relay-points?lat&lon&radius` → Core `/relay-point-profiles/nearby` | Core (distance calculée côté serveur, `distanceKind` indiqué) |
| Position du point (candidature, fiche) | `ApplyWizard`, `relay-points/[id]` | adresse du Core (`/api/addresses/{id}`) |

Limites connues : pas de test avec un vrai jeton MAAS (quota et permission du client `prod-platform-backend` à confirmer
auprès du Kernel), couverture Côte d'Ivoire non confirmée.

## Ce que gère l'espace gestionnaire

Tout passe par le BFF (`src/app/api/relay-points/[id]/…`), qui vérifie que le point appartient à la personne connectée avant d'appeler le Core avec son jeton.

| Vue | Ce qu'elle fait | Routes du Core |
|---|---|---|
| Colis en stock, Colis attendus, dépôt, remise | stock, enregistrement et remise des colis | `/relay-point-profiles/mine/**`, `/api/relay-deposits/**` |
| Non retirés | colis restés au point, comparés aux jours gratuits de **sa** politique de frais | stock + `/pricing` |
| Envois & guichet | envoi pris au comptoir (devis ou prix fixe), candidatures des livreurs, choix payé | `/api/announcements/mine`, `/api/announcements`, `/api/delivery-needs`, `…/selection/{challenge,confirm}` |
| Flotte | véhicules du point, conducteur, maintenance, mise hors service | `/relay-point-profiles/mine/fleet/**` |
| Horaires, Frais | réglages du point | `/mine/opening-hours`, `/pricing` |

| Codes du guichet, messagerie du colis | pour un colis attendu ou stocké : code de **dépôt** / de **sortie** du guichet (masqué, lu au clic, jamais gardé), « Envoyer au livreur » avec avertissement, fils par paire avec bulles CODE | `/api/relay-handovers/codes` (POST pour créer, GET `issue=false` pour relire), `/api/v1/parcel-codes/**`, `/api/v1/chat/PARCEL/**` |
| Mon compte | bandeau de sanction (restreint, suspendu, banni), message au support, vérification d'identité | `/api/v1/users/me`, `/users/me/support-message`, `/media/evidence`, `/kyc/submit` |

Codes de remise : 6 chiffres. Le guichet détient le code de dépôt et le code de sortie ; le code de livraison est tapé à la remise (jamais accepté dans un relais intermédiaire, 409 `NOT_DESTINATION_RELAY`). Cinq essais faux bloquent l'étape 15 minutes (429 `HANDOVER_CODE_BLOCKED`) : la fenêtre de remise affiche un compte à rebours. Aucun code n'est mis en cache, stocké sur l'appareil ni écrit dans un journal (réponses `no-store`, masquage automatique après 20 s ou au passage en arrière-plan).

Limites connues : l'échéance de garde officielle d'un colis n'est pas exposée au point (la vue « Non retirés » s'appuie sur les jours gratuits) ; la liste des envois est celle du compte, une annonce ne pouvant pas être rattachée à un point précis ; le personnel du point (`/api/v1/relay-operators`) n'a pas d'écran.

## Deux portails Yowyob

- **`auth-dev.yowyob.com`** (`YOWAUTH_URL`) : l'authentification seulement (SSO, « Se connecter », « Changer de compte »).
- **`dev.yowyob.com`** : espaces, organisations, agences et services abonnés. POINT y envoie l'utilisateur (nouvel onglet) quand son jeton n'a pas d'agence : page « Candidater », liste « Mes points » vide. Une fois créés, il les choisit avec « Changer d'organisation ».

L'adresse du second portail est écrite dans le code (`DEFAULT_CONSOLE_URL`, `src/lib/server/sso/config.ts`) pour ne dépendre d'aucune variable du serveur ; `YOWYOB_CONSOLE_URL` la remplace si elle est définie.

## Design et langues

Un seul jeu de couleurs et de composants pour toute la suite TiiBnTick (mêmes jetons que Go et Entry : `--paper`, `--ink`,
`--accent #ea580c`, variante sombre) ; les primitives (`src/components/ui`, `src/components/motion`) sont celles de Go.
Chaque lecture a ses états (squelette, erreur avec « Réessayer », vide, aucun résultat), chaque écriture un bouton occupé et
une erreur dans la fenêtre sans perdre les saisies ; une animation d'attente apparaît au-delà de 5 s ; `prefers-reduced-motion`
est respecté. Français et anglais : catalogues plats `src/i18n/{fr,en}.json`, langue mémorisée par le cookie `tnt_lang`
et par compte (`/api/me/language`) ; `python3 scripts/i18n-sync.py check` vérifie la parité des clés.
