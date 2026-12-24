import { defineProvider } from "@repo/extension-sdk";

import { type Services, accessOf } from "./access";
import { dbOf } from "./context";
import { drizzleStore } from "./drizzle-store";
import type { Action } from "./permissions-file";
import { permissionsData } from "./permissions-data";
import { ADMIN_ID } from "./permissions-file";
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
    /**
     * The role of a person by its id, and whether it is the Admin of the application: for the
     * extensions that give a profile and must read the role of the caller and of the receiver.
     */
    async roleIdOf(userId: string) {
      const role = await roleRefOf(permissionsData(), drizzleStore(dbOf(context)), userId);
      return role ? { id: role.id, isAdmin: role.id === ADMIN_ID } : null;
    },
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
