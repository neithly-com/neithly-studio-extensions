import { defineNode } from "@repo/extension-sdk";
import { z } from "zod";

import { verifyPassword } from "./password";

// For a workflow that asks for the password again before a sensitive change.
export default defineNode({
  name: { en: "Check a password", fr: "Vérifier un mot de passe" },
  description: {
    en: "Says whether a password is the one of a hash kept by Basic Auth.",
    fr: "Dit si un mot de passe est celui d'une empreinte gardée par Basic Auth.",
  },
  category: "auth",
  icon: "shield-check",
  input: z.object({ password: z.string(), hash: z.string() }),
  fields: {
    password: { label: { en: "Password", fr: "Mot de passe" } },
    hash: { label: { en: "Hash", fr: "Empreinte" } },
  },
  output: z.object({ valid: z.boolean() }),
  run: async ({ password, hash }) => ({ valid: await verifyPassword(password, hash) }),
});
