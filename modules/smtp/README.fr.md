# SMTP

Envoyez des e-mails depuis une application NestJS du projet par votre propre serveur SMTP : celui
de votre hébergeur, d'un service d'envoi, ou un serveur que vous faites tourner.

Ajoutée à une application, l'extension apporte :

- une réponse au service **E-mails** : choisissez « SMTP » pour ce service dans les réglages du
  projet, et ce que les autres extensions et votre code envoient avec `email.send` passe par votre
  serveur ;
- un bloc pour les workflows, **Envoyer un e-mail** (destinataire, objet, message), dans le groupe
  « Extensions · e-mails » de l'éditeur visuel.

## Réglages

Chacun est une variable de l'application, à renseigner dans chaque environnement. Rien n'est gardé
dans le dépôt.

| Variable        | Ce que c'est                                                                     |
| --------------- | -------------------------------------------------------------------------------- |
| `SMTP_HOST`     | Le serveur, `smtp.example.com`                                                   |
| `SMTP_PORT`     | Son port : 587 par défaut                                                        |
| `SMTP_SECURITY` | `starttls` (par défaut, port 587), `tls` (port 465) ou `none`                    |
| `SMTP_USER`     | Le nom d'utilisateur ; laissez-le vide pour un serveur qui n'en demande pas      |
| `SMTP_PASSWORD` | Le mot de passe de cet utilisateur                                               |
| `SMTP_FROM`     | L'expéditeur, `boutique@example.com` ou `Boutique <boutique@example.com>`        |

Avec `starttls`, un serveur qui ne propose pas de chiffrement est refusé. N'utilisez `none` que
pour un serveur sur la même machine ou sur un réseau privé : le mot de passe et les e-mails
circulent alors en clair.

Un envoi qui échoue est une erreur pour celui qui l'a demandé, avec le code du serveur
(`EAUTH 535`, par exemple) et rien du message. Il n'est pas retenté : un pas de workflow dit
combien d'essais il fait.
