import { hook } from "@neithly-com/sdk";
import { eq } from "drizzle-orm";

import { passwords } from "./passwords.table";

export default hook.personStatus(async ({ person, db }) => {
  const [password] = await db
    .select({ personId: passwords.personId })
    .from(passwords)
    .where(eq(passwords.personId, person.id));
  return password
    ? { status: { en: "Password set", fr: "Mot de passe défini" } }
    : {
        status: { en: "No password", fr: "Aucun mot de passe" },
        detail: {
          en: "They cannot sign in with an email and a password yet.",
          fr: "La personne ne peut pas encore se connecter par e-mail et mot de passe.",
        },
      };
});
