# GitHub Auth

Connectez-vous à une application NestJS du projet avec GitHub (OAuth).

Ajoutée à une application, l'extension apporte :

- la table `github_auth_users`, un compte par identifiant GitHub, avec son login, son nom, son
  adresse e-mail et son avatar, remis à jour à chaque connexion ;
- `GET /auth/github` : redirige vers GitHub, avec un état gardé dans un cookie de dix minutes ;
- `GET /auth/github/callback` : l'endroit où GitHub renvoie la personne. Avec
  `GITHUB_AUTH_APP_URL`, il redirige vers cette page avec `#token=…&expiresAt=…` ; sans, il répond
  `{ "token", "expiresAt" }` ;
- `GET /auth/github/me` : le compte GitHub de la personne connectée ;
- un fournisseur d'authentification `github` : une requête avec `Authorization: Bearer <token>` a
  son utilisateur, nommé comme sur GitHub, ou par son login. Le jeton d'un compte supprimé est
  refusé.

Elle se place à côté de Basic Auth dans la même application : chacune signe ses jetons avec sa
propre clé, et chaque fournisseur ne reconnaît que les siens.

## Réglages

| Variable                    | Ce que c'est                                                                      |
| --------------------------- | --------------------------------------------------------------------------------- |
| `GITHUB_AUTH_CLIENT_ID`     | Le Client ID d'une app OAuth de GitHub (Settings › Developer settings)            |
| `GITHUB_AUTH_CLIENT_SECRET` | Son secret client                                                                 |
| `GITHUB_AUTH_CALLBACK_URL`  | L'adresse publique de `/auth/github/callback`, telle que l'app OAuth l'a          |
| `GITHUB_AUTH_APP_URL`       | La page du projet qui reçoit le jeton, facultative                                |
| `GITHUB_AUTH_SECRET`        | La clé qui signe les jetons, 32 caractères au moins                               |
| `GITHUB_AUTH_TOKEN_TTL`     | La durée d'un jeton, en secondes : 3600 par défaut                                |

L'application atteint `github.com` et `api.github.com`. Elle demande à GitHub de lire seulement le
profil et l'adresse e-mail.

## Comment elle est faite

Un seul plan, `plans/default.json`. Les tests de `src/*.test.ts` se lancent avec `node --test` et
ne sont pas copiés dans le projet.
