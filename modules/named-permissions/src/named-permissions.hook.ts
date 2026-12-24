import { defineHook } from "@repo/extension-sdk";
import { Global, Module } from "@nestjs/common";

import { loadRules } from "./context";
import { namedPermissionsOf } from "./from-services";
import { NAMED_PERMISSIONS, RequiresGuard } from "./requires";

/** What the module of extensions lends, by name (`ExtensionsModule.forRoot(…, { services })`). */
const EXTENSION_SERVICES = Symbol.for("nocode.extension-services");

/**
 * Provides the functions to `@Requires`. The rules are read here, at start: a missing or invalid
 * file throws, so the application does not start rather than start open.
 */
@Global()
@Module({
  providers: [
    RequiresGuard,
    {
      provide: NAMED_PERMISSIONS,
      inject: [EXTENSION_SERVICES],
      useFactory: (services: Record<string, unknown>) => {
        const rules = loadRules();
        return namedPermissionsOf(services, () => rules);
      },
    },
  ],
  exports: [NAMED_PERMISSIONS, RequiresGuard],
})
export class NamedPermissionsModule {}

export default defineHook({ at: "nestjs.imports@1", module: NamedPermissionsModule });
