import { defineNode } from "@repo/extension-sdk";
import { z } from "zod";

import { hashPassword } from "./password";

// For a workflow that makes accounts itself (an import, an invitation): the hash to keep in
// `basic_auth_users.password_hash`, never the password.
export default defineNode({
  name: { en: "Hash a password", fr: "Chiffrer un mot de passe" },
  description: {
    en: "Gives the hash to keep in place of a password, as sign-up keeps it.",
    fr: "Donne l'empreinte à garder à la place d'un mot de passe, comme l'inscription la garde.",
  },
  category: "auth",
  icon: "key-round",
  input: z.object({ password: z.string().min(10) }),
  fields: { password: { label: { en: "Password", fr: "Mot de passe" } } },
  output: z.object({ hash: z.string() }),
  run: async ({ password }) => ({ hash: await hashPassword(password) }),
});
