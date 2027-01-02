# Basic Auth

Connectez-vous à une application NestJS du projet avec une adresse e-mail et un mot de passe.

Basic Auth travaille sur **les personnes de votre projet** (la table de type Utilisateurs) : votre
propre table, comme `clients`, ou `auth_users`. À l'ajout, l'outil demande quelle colonne tient
l'adresse e-mail et, si vous en avez une, laquelle dit qu'un compte est bloqué. Il faut une
application avec le moteur de workflows, et Neithly Studio 2026.12.28 ou plus récent.

Ajoutée à une application, l'extension apporte :

- les mots de passe, hachés avec scrypt, dans une table du module (`basic_auth_passwords`) qui pointe
  vers la personne et part avec elle. Rien n'est écrit dans votre table hors la ligne d'une nouvelle
  personne ;
- `POST /auth/login` et, quand **Laisser les gens s'inscrire** est activé, `POST /auth/register`
  (10 caractères au moins ; une inscription refuse les mots de passe que tout le monde essaie en
  premier et celui qui est fait de l'adresse, une connexion n'applique pas cette règle). Les deux
  répondent `{ "token", "expiresAt" }`. Une inscription crée la personne avec le workflow
  « New person » de votre projet : envoyez-lui les autres champs que ce workflow déclare, tout autre
  est refusé ;
- `GET /auth/me` : `{ "id", "email", "name" }` de la personne connectée ;
- `POST /auth/logout` : déconnecte le compte, sur tous ses appareils : ses jetons cessent de marcher
  aussitôt ;
- un fournisseur d'authentification : une requête avec `Authorization: Bearer <token>` a sa personne,
  donc les routes avec `access: "user"`, et une route de l'application qui demande une personne
  connectée, l'acceptent ;
- des [liens d'accès](#liens-daccès), pour choisir un mot de passe ;
- trois blocs pour les workflows : **Créer un lien d'accès**, **Chiffrer un mot de passe** et
  **Vérifier un mot de passe**.

## Liens d'accès

Pour les personnes que votre table avait avant Basic Auth, celles qu'un admin ajoute, et un mot de
passe oublié.

1. Écrivez une page dans votre front qui lit `token` dans son adresse, demande un mot de passe, et
   envoie `{ "token", "password" }` à `POST /auth/access-link`.
2. Donnez l'adresse de cette page à `BASIC_AUTH_PASSWORD_PAGE`.
3. Créez un lien : avec le bloc **Créer un lien d'accès** dans un workflow, qui l'envoie (il donne
   `link`, `email` et `name`), ou depuis la ligne de la personne dans la console, onglet
   **Extensions**.

Un lien sert une fois, pendant 24 heures, et un nouveau annule l'ancien. Seule son empreinte est
gardée. Choisir un mot de passe avec lui ferme les sessions ouvertes avec l'ancien. Le journal d'un
run ne montre jamais le jeton, puisqu'il est dans la requête de l'adresse. Une personne bloquée par
la colonne que vous avez reliée ne peut pas s'en servir : reliez cette colonne, `auth_users.blocked`
compris.

## Connexion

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

| Réglage                     | Ce qu'il fait                                                                |
| --------------------------- | ---------------------------------------------------------------------------- |
| Laisser les gens s'inscrire | Ajoute `POST /auth/register`. Désactivé, les gens reçoivent un lien d'accès. |
| `BASIC_AUTH_SECRET`         | La clé qui signe les jetons, 32 caractères au moins.                         |
| `BASIC_AUTH_TOKEN_TTL`      | La durée d'un jeton, en secondes : 3600 par défaut.                          |
| `BASIC_AUTH_PASSWORD_PAGE`  | L'adresse de votre page de mot de passe, pour les liens d'accès.             |

Un jeton est signé, pas gardé : il prend fin quand il expire, quand sa personne ou son mot de passe
est supprimé, quand elle se déconnecte ou choisit un nouveau mot de passe, ou pour tout le monde
quand la clé change.

## Mise à jour depuis la version 1

Au premier démarrage de chaque environnement, chaque compte de la version 1 est rattaché à sa
personne, en une transaction, et chacun garde son mot de passe.

- Avec `auth_users`, une personne garde son identifiant, donc son rôle reste le sien ; une ligne qui
  manque est créée et l'e-mail rempli.
- Avec votre propre table, un compte est relié à la ligne qui a son e-mail, sans tenir compte de la
  casse. Un compte sans cette ligne ne peut pas se connecter : l'application dit combien au démarrage,
  et réessaie à chaque démarrage une fois les personnes ajoutées. Tout le monde se reconnecte après la
  mise à jour, puisque les identifiants changent.

La table `basic_auth_users` reste, elle n'est plus écrite : revenir à la version 1 rouvre les comptes,
avec les mots de passe qu'ils avaient à la mise à jour. Ses lignes partent avec leur personne.

**Changé depuis la version 1** : `GET /auth/me` donne `name` à la place de `createdAt`, et le module
ne garde plus de comptes à lui.

## Comment elle est faite

`extension.ts` et les fichiers de `src/` suivent le SDK de l'outil (`@neithly-com/sdk`, ADR 0051 et 0100) ; `plans/` contient un plan par valeur de `registration`, que l'outil applique. Les tests de
`src/*.test.ts` se lancent avec `node --test` ; `witness/` tient celui qui rattache les comptes sur un
vrai PostgreSQL (`scripts/witness-people.sh`). Aucun n'est copié dans le projet.
