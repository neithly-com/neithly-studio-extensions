# Basic Auth

Connectez-vous à une application NestJS du projet avec une adresse e-mail et un mot de passe.

Ajoutée à une application, l'extension apporte :

- la table `basic_auth_users` (adresse e-mail en minuscules, mot de passe haché avec scrypt).
  L'empreinte est une colonne secrète : l'outil ne la montre à personne ;
- `POST /auth/login` et, quand **Laisser les gens s'inscrire** est activé, `POST /auth/register` :
  tous deux prennent `{ "email", "password" }` (10 caractères au moins ; une inscription refuse les
  mots de passe que tout le monde essaie en premier et celui qui est fait de l'adresse, une
  connexion n'applique pas cette règle) et répondent `{ "token", "expiresAt" }` ;
- `GET /auth/me` : le compte de la personne connectée ;
- `POST /auth/logout` : déconnecte le compte, sur tous ses appareils : ses jetons cessent de
  marcher aussitôt ;
- un fournisseur d'authentification : une requête avec `Authorization: Bearer <token>` a son
  utilisateur, donc les routes avec `access: "user"`, de ce module ou d'un autre, l'acceptent, comme
  une route de l'application qui demande une personne connectée. Le nom de la personne est son
  adresse e-mail : un workflow qui répond `currentUser.name` aux autres la montre ;
- deux blocs pour les workflows, dans le groupe « Extensions · auth » de l'éditeur visuel :
  **Chiffrer un mot de passe** donne l'empreinte à garder pour un compte qu'un workflow crée
  (10 caractères au moins, comme à l'inscription), et **Vérifier un mot de passe** dit si un mot de
  passe est celui d'une empreinte gardée.

La connexion répond de la même façon pour une adresse inconnue et pour un mauvais mot de passe,
met le même temps pour les deux, et accepte dix essais par minute depuis une même adresse (cinq
inscriptions). Au-delà de cinq mauvais mots de passe sur une même adresse e-mail en quinze minutes,
chaque mauvais essai attend aussi un peu plus longtemps (jusqu'à trois secondes), et les essais sur
cette adresse sont vérifiés l'un après l'autre (quatre au plus peuvent attendre ; les autres sont
invités à réessayer). Celui qui devine est ralenti, et le titulaire du compte entre, un peu plus
tard tant que quelqu'un devine. Un bon mot de passe fait oublier les mauvais. Ces comptes vivent
dans la mémoire du processus : avec plusieurs instances, chacune garde les siens.

### Derrière un proxy

La limite par adresse lit l'adresse de la requête. Derrière un proxy auquel l'application ne fait
pas confiance, tous les visiteurs ont l'adresse du proxy et partagent un seul compte : une personne
peut alors faire attendre les autres. L'application générée fait confiance aux adresses de
bouclage et de réseau privé (`app.setup.ts` : `trust proxy`) ; un proxy sur une adresse publique,
ou un hébergeur qui ajoute son propre saut, doit y être ajouté (`"trust proxy"` accepte une liste
d'adresses, un nombre de sauts ou `true` quand rien d'autre ne peut atteindre l'application), et le
proxy doit envoyer `X-Forwarded-For`. Vérifiez en vous connectant depuis deux réseaux : les deux ne
doivent pas partager le compte.

## Réglages

| Réglage                     | Ce qu'il fait                                                           |
| --------------------------- | ----------------------------------------------------------------------- |
| Laisser les gens s'inscrire | Ajoute `POST /auth/register`. Désactivé, les comptes se font autrement. |
| `BASIC_AUTH_SECRET`         | La clé qui signe les jetons, 32 caractères au moins.                    |
| `BASIC_AUTH_TOKEN_TTL`      | La durée d'un jeton, en secondes : 3600 par défaut.                     |

Un jeton est signé, pas gardé : il prend fin quand il expire, quand son compte est supprimé, se
déconnecte ou change de mot de passe (même par un workflow qui écrit une nouvelle empreinte), ou
pour tout le monde quand la clé change. Une mise à jour depuis une version sans déconnexion
déconnecte tout le monde une fois.

## Comment elle est faite

`extension.ts` et les fichiers de `src/` suivent le SDK de l'outil (`@repo/extension-sdk`,
ADR 0051) ; `plans/` contient un plan par valeur de `registration`, que l'outil applique. Les tests
de `src/*.test.ts` se lancent avec `node --test` et ne sont pas copiés dans le projet.
