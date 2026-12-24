import { defineProvider } from "@repo/extension-sdk";

import { type Services, accessOf } from "./access";
import { dbOf } from "./context";
import { drizzleStore } from "./drizzle-store";
import type { Action } from "./permissions-file";
import { permissionsData } from "./permissions-data";
import { roleRefOf } from "./role-of";

const PROFILES = "neithly-com--profiles";
const SCOPE = "neithly-com--scope";

/**
 * What the core lends the blocks, the routes and the free functions of the project: one answer to
 * « can this person do this on this table, and on which rows », combining the role, the profiles
 * and the scope (ADR 0092). The other extensions are read when it is called, through the registry,
 * and only those that are installed: one that is installed and fails throws, and the caller refuses.
 */
export default defineProvider({
  kind: "service",
  name: "permissions",
  build: (context) => ({
    async access(userId: string, table: string, action: Action) {
      const file = permissionsData();
      const role = await roleRefOf(file, drizzleStore(dbOf(context)), userId);
      const services: Services = {
        profiles: context.use(PROFILES) as Services["profiles"],
        scope: context.use(SCOPE) as Services["scope"],
      };
      return accessOf(file, role, services, userId, table, action);
    },
  }),
});
