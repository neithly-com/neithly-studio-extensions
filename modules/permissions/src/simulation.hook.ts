import { defineHook } from "@repo/extension-sdk";

import type { Services } from "./access";
import { permissionsData } from "./permissions-data";
import { simulatePermissions } from "./simulate";

const PROFILES = "neithly-com--profiles";
const SCOPE = "neithly-com--scope";

/**
 * Answers the simulation of Dev (`api.simulation@1`): what a role, some profiles and maybe a person
 * could do on each protected table, counted by the same `accessOf` as the routes. It reads only.
 */
export default defineHook({
  at: "api.simulation@1",
  run: (input, context) =>
    simulatePermissions(
      permissionsData(),
      {
        profiles: context.use(PROFILES) as Services["profiles"],
        scope: context.use(SCOPE) as Services["scope"],
      },
      input,
    ),
});
