import {
  applyDecorators,
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  SetMetadata,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";

import { PermissionRefused } from "./errors";
import { refusalOf } from "./require-check";
import type { NamedPermissions } from "./service";

/** Where the module of this extension provides the functions; absent, every `@Requires` refuses. */
export const NAMED_PERMISSIONS = Symbol.for("neithly.named-permissions");
const REQUIRED = "neithly:required-permissions";

/**
 * Lets a signed-in person in if they hold any of the permissions the route names. Put it after
 * `@ForUser()`, which says who is calling; without a caller the route answers 401. The check is of
 * the permission alone (any row): a route that acts on one row calls `assertCan(name, user, { id })`.
 * Closed by construction: no service, an unknown permission, or an error all refuse.
 */
@Injectable()
export class RequiresGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Optional() @Inject(NAMED_PERMISSIONS) private readonly service?: NamedPermissions,
  ) {}

  async canActivate(context: ExecutionContext) {
    const names = this.reflector.getAllAndOverride<readonly string[] | undefined>(REQUIRED, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!names || names.length === 0) throw new ForbiddenException("This route needs a permission");
    const { currentUser } = context.switchToHttp().getRequest<{ currentUser?: { id: string } }>();
    const refusal = await refusalOf(this.service, names, currentUser);
    if (refusal === undefined) return true;
    throw refusal === 401
      ? new UnauthorizedException("This route needs a signed-in user")
      : new ForbiddenException(
          refusal === 403 ? `This route needs the permission ${names.join(" or ")}` : refusal,
        );
  }
}

/** `@Requires("orders.cancel")`, or several names when any one suffices. */
export const Requires = (...names: [string, ...string[]]) =>
  applyDecorators(SetMetadata(REQUIRED, names), UseGuards(RequiresGuard));

/** An error of `assertCan` as the HTTP exception of its status, for a route that calls it. */
export function httpError(error: unknown): unknown {
  if (!(error instanceof PermissionRefused)) return error;
  return error.status === 404
    ? new NotFoundException(error.message)
    : new ForbiddenException(error.message);
}
