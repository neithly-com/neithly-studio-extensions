# Stockage S3

Gardez les fichiers d'une application NestJS du projet dans un bucket S3, ou dans un stockage
compatible : AWS, Cloudflare R2, Scaleway, Backblaze B2, MinIO.

Ajoutée à une application, l'extension apporte :

- une réponse au service **Fichiers** : choisissez « S3 storage » pour ce service dans les
  réglages du projet, et ce que les autres extensions et votre code gardent avec `files.save`,
  `read`, `link` et `remove` va dans votre bucket. Chaque extension écrit dans son propre dossier ;
- quatre blocs pour les workflows, dans le groupe « Extensions · fichiers » de l'éditeur visuel :
  **Enregistrer un fichier** (un texte), **Lire un fichier**, **Lien vers un fichier** et
  **Supprimer un fichier**. Ils voient tout le bucket, dossiers des extensions compris.

L'extension ne crée pas le bucket : créez-le d'abord, en privé.

## Réglages

Chacun est une variable de l'application, à renseigner dans chaque environnement. Rien n'est gardé
dans le dépôt.

| Variable               | Ce que c'est                                                       |
| ---------------------- | ------------------------------------------------------------------ |
| `S3_BUCKET`            | Le bucket                                                          |
| `S3_REGION`            | Sa région : `us-east-1` par défaut, `auto` pour Cloudflare R2      |
| `S3_ENDPOINT`          | L'adresse du service, `https://…` ; laissez-la vide pour AWS       |
| `S3_ACCESS_KEY_ID`     | La clé d'accès                                                     |
| `S3_SECRET_ACCESS_KEY` | Son secret                                                         |

Ne donnez à la clé que ce qu'il lui faut sur ce bucket : lire, écrire et supprimer ses objets (et
le lister, sinon un fichier absent est lu comme refusé sur AWS).

Toute personne qui a un lien ouvre le fichier jusqu'à son expiration, et le lien contient
l'identifiant de la clé d'accès : il est aussi gardé dans le journal du workflow qui l'a créé.

Un lien est construit à partir de l'adresse du service : quand l'application atteint le stockage
par un nom privé (`http://minio:9000`), un navigateur ne peut pas ouvrir ses liens.

**Lire un fichier** refuse un fichier qui n'est pas du texte. Un fichier est tenu en mémoire
pendant qu'il est enregistré ou lu : l'extension est faite pour des documents et des images, pas
pour des fichiers de plusieurs centaines de mégaoctets. Une requête refusée est une erreur avec le
code du stockage (`403 AccessDenied`, par exemple).
