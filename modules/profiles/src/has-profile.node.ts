import { defineNode } from "@repo/extension-sdk";
import { z } from "zod";

import { dbOf } from "./context";
import { drizzleStore } from "./drizzle-store";
import { hasProfile } from "./profiles-of";

// Reads only: allowed in any workflow. A person or a profile that does not exist answers false.
export default defineNode({
  name: { en: "Has a profile", fr: "A un profil" },
  description: {
    en: "Tells whether a person holds a profile, such as Seller or Accounting.",
    fr: "Dit si une personne a un profil, comme Vendeur ou Compta.",
  },
  category: "auth",
  icon: "badge-check",
  input: z.object({ user: z.string(), profile: z.string() }),
  output: z.object({ allowed: z.boolean() }),
  run: async ({ user, profile }, context) => ({
    allowed: await hasProfile(drizzleStore(dbOf(context)), user, profile),
  }),
});
