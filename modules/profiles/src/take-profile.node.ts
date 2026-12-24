import { defineNode } from "@repo/extension-sdk";
import { z } from "zod";

import { callerOf, dbOf, profilesOf, rolesOf } from "./context";
import { drizzleStore } from "./drizzle-store";
import { changeProfile } from "./profiles-file";

// Changes who holds a profile: refused (403/404) by the rules of `changeProfile`, never silently.
export default defineNode({
  name: { en: "Take a profile away", fr: "Retirer un profil" },
  description: {
    en: "Takes a profile away from a person, if the signed-in person may do it.",
    fr: "Retire un profil à une personne, si la personne connectée peut le faire.",
  },
  category: "auth",
  icon: "badge-minus",
  input: z.object({ user: z.string(), profile: z.string() }),
  output: z.object({ done: z.boolean() }),
  run: async ({ user, profile }, context) => {
    const store = drizzleStore(dbOf(context));
    const role = await rolesOf(context).roleIdOf(user);
    const result = await changeProfile(profilesOf(context), store, {
      action: "take",
      userId: user,
      userRoleId: role?.id ?? null,
      profile,
      caller: await callerOf(context, store.profileIdsOf),
    });
    if (!result.done) throw new Error(`${result.status}: ${result.message}`);
    return { done: true };
  },
});
