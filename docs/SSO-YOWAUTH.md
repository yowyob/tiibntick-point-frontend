# Connexion unifiée Yowyob (SSO) — TiiBnTick Point relais

Contrat : `SSO-CONTRAT.md` et `cahier-sso-applications.pdf` (dossier `yowauth-SSO/` du monorepo), guide public
<https://auth-dev.yowyob.com/docs/sso>. Standard OAuth 2.0 « code d'autorisation + PKCE » (RFC 6749 §4.1, RFC 7636, RFC 9700).

Les boutons **Se connecter avec Yowyob** et **Créer un compte** envoient la personne sur Yowyob One ID (mot de passe, code
de vérification, e-mail, choix de l'organisation), qui la renvoie ici, connectée. Tant que les cinq variables ne sont pas
toutes remplies, la connexion est annoncée indisponible : il n'y a plus de formulaire de mot de passe, One ID est le seul moyen
de se connecter.

## Adresses (port local par défaut : **3030**)

| Environnement | Application | Adresse de retour à déclarer au Kernel |
|---|---|---|
| Local | `http://localhost:3030` (`npm run dev`) | `http://localhost:3030/auth/callback` |
| Production | `https://tiipoint-dev.yowyob.com` | `https://tiipoint-dev.yowyob.com/auth/callback` |

L'adresse doit être déclarée **à l'identique** sur `KERNEL_CLIENT_ID` (`tibntick-backend`, partagé avec Entry, Go et le Core) ;
la mise à jour (`PUT /api/client-applications/{id}/redirect-uris`) **remplace toute la liste** : envoyer toutes les adresses.
Le portail ne vérifie la déclaration qu'**après** la connexion (« Cette application n'est pas correctement déclarée »).

## Fichiers

| Rôle | Fichier |
|---|---|
| Module du contrat (copie de `yowauth-sso.ts`) | `src/lib/server/sso/yowauth-sso.ts` |
| Configuration, cookie du parcours, `next` sûr | `src/lib/server/sso/config.ts` |
| Appels serveur au Kernel (profil, rafraîchissement, révocation) | `src/lib/server/sso/kernel.ts` |
| Jetons + profils Kernel/Core → session de l'interface | `src/lib/server/sso/session.ts` |
| Lanceur d'applications (adresses) | `src/lib/server/sso/apps.ts` |
| Routes | `src/app/api/auth/sso/{start,callback,status,refresh,logout,contexts,apps}/route.ts` |
| Adresse de retour | `src/app/auth/callback/page.tsx` |
| Écran de connexion / création | `src/components/auth/SsoLoginCard.tsx` (`/login`, `/inscription`, `/rp-manager/login`) |
| Lanceur et changement d'organisation | `src/components/shell/AppLauncher.tsx`, `WorkspaceDialog.tsx` |
| Renouvellement des jetons | `src/lib/sessionRefresh.ts` (intercepteur axios et `apiFetch`) |

## Déroulé

1. Lien `GET /api/auth/sso/start[?prompt=create|login|select_account&organization_id=&agency_id=&next=/chemin]`. Le serveur
   garde `state` + vérificateur PKCE dans un cookie **HttpOnly, SameSite=Lax, 10 min** et redirige vers `YOWAUTH_URL`.
2. One ID renvoie sur `YOWAUTH_REDIRECT_URI?code&state` ; la page `/auth/callback` envoie `{code, state}` à
   `POST /api/auth/sso/callback`, qui échange le code (clé de l'application cliente, jamais côté navigateur), lit le profil du
   Kernel puis le profil métier du Core (`GET /api/auth/me`) et rend la session.
3. La session est stockée comme avant (`tiibntick_user`, avec `via: "sso"`). Le jeton est renouvelé avant d'expirer
   (`/api/auth/sso/refresh`) ; la déconnexion le révoque au Kernel et ferme la session One ID.
4. **Espace propriétaire** (`/rp-manager`) : `/api/relay-auth/me` accepte la session Yowyob ; l'identité est vérifiée par le
   Core. Le magasin des gestionnaires reste en mémoire (maquette) : un compte Yowyob sans point relais lié voit un espace vide.

## Lanceur d'applications et changement d'organisation

Grille en haut de page : TiiBnTick, Go, Agency, Market, Link, Stockman, Fabric, KSM, Yowyob One ID (la console
d'administration n'est proposée qu'aux comptes administrateurs). Les adresses se calculent à l'ouverture ; les applications
qui exposent `/api/auth/sso/start` reçoivent l'organisation et l'agence de la session. L'environnement (`-dev` ou non) suit le
**portail** configuré (`YOWAUTH_URL`), pas le nom d'hôte, car TiiBnTick utilise le Kernel de développement même en production.
« Changer d'organisation » liste `GET /api/auth/me/contexts` et change de contexte sans mot de passe
(`POST /api/auth/switch-context`) ; second facteur exigé → redirection vers le portail (`prompt=select_account`).
**Changer de compte** (à côté de « Se déconnecter », dans l'espace gestionnaire) : le Kernel révoque la session de One ID,
la session locale est effacée, puis la personne est renvoyée vers `GET /api/auth/sso/start?prompt=login` ; le portail propose
alors les comptes déjà utilisés sur l'appareil (comportement « Changer de compte » de KSM). Aucune adresse du portail n'est
écrite en dur : elle suit `YOWAUTH_URL`.
Ne pas poser de « service d'accès » sur `tibntick-backend` : il bloquerait les organisations non abonnées sur Entry, Go et le Core.

## Variables d'environnement (serveur uniquement)

Voir `.env.example`. Fichiers réels (non suivis par git) : `.env.local` (local), `.env.production` et
`secrets-plateformes/env-serveur-tiibntick-relaypoint-frontend.env` (à transmettre au devops par un canal sécurisé).
