import { action, error } from "@neithly-com/sdk";

import { createLink } from "./links";
import { people } from "./people";

export default action(
  { en: "Create an access link", fr: "Créer un lien d'accès" },
  {
    on: people,
    allows: [
      {
        en: "Whoever opens it enters the account and chooses a new password.",
        fr: "Quiconque l'ouvre entre dans le compte et choisit un nouveau mot de passe.",
      },
      { en: "It works once, for 24 hours.", fr: "Il sert une fois, pendant 24 heures." },
    ],
    keeps: [
      {
        en: "The current password, until the link is used.",
        fr: "Le mot de passe actuel, tant que le lien n'est pas utilisé.",
      },
    ],
  },
  async ({ row, db, settings }) => {
    if (row.blocked) throw error(409, "This account is blocked");
    return {
      status: "Link created, valid for 24 hours",
      copy: await createLink(db, row.id, settings.passwordPage),
    };
  },
);
