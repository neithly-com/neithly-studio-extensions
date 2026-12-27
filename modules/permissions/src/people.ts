import { users } from "@neithly-com/sdk/table";

/**
 * The people of the project: the table of type Users, whatever it is called, or `auth_users` until a
 * project chooses one (ADR 0100). This extension asks for the identifier only.
 */
export const people = users.with({});
