import { PermissionRefused } from "./errors";
import type { NamedPermissions } from "./service";

/**
 * What `@Requires` decides, apart from NestJS so that it can be tested alone: `undefined` lets the
 * request in, 401 means no caller, 403 refuses, and a string is a refusal with its own sentence.
 * It lets in only when a permission is held; everything else (no service, no caller, an unknown
 * name, an error of the rules) refuses, so that removing the extension, or breaking its file, never
 * opens a route.
 */
export async function refusalOf(
  service: Pick<NamedPermissions, "can"> | undefined,
  names: readonly string[],
  caller: { id: string } | undefined,
): Promise<undefined | 401 | 403 | string> {
  if (names.length === 0) return 403;
  if (!caller) return 401;
  if (!service) return 403;
  try {
    for (const name of names) if (await service.can(name, caller)) return undefined;
  } catch (error) {
    if (error instanceof PermissionRefused) return error.message;
    // A failure to read the rules is not an answer: it stays an error (500), and nothing is let in.
    throw error;
  }
  return 403;
}
