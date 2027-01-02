import type { Db } from "@neithly-com/sdk/table";
import { Inject, Injectable, Module, type OnApplicationBootstrap } from "@nestjs/common";
import { defineHook } from "@repo/extension-sdk";

import { moved } from "./move";

/** What the module of the extensions lends by name, read when asked. */
const EXTENSION_SERVICES = Symbol.for("nocode.extension-services");

@Injectable()
class MoveAccounts implements OnApplicationBootstrap {
  constructor(@Inject(EXTENSION_SERVICES) private readonly services: { db: Db }) {}

  async onApplicationBootstrap() {
    // Logged, not thrown: the application still starts where the database does not answer (the
    // OpenAPI document is built so), and the routes try again.
    await moved(this.services.db).catch((error: unknown) => {
      console.warn(
        `Basic Auth: the accounts of version 1 are not moved yet (${error instanceof Error ? error.message : String(error)})`,
      );
    });
  }
}

@Module({ providers: [MoveAccounts] })
class BasicAuthMoveModule {}

export default defineHook({ at: "nestjs.imports@1", module: BasicAuthMoveModule });
