/** What the answer needs of the database: a fake one tests the rules without any. */
export interface RolesStore {
  /**
   * Makes Admin and the default role if they are not there yet, and, once, gives each person who
   * already had a role in `auth_users.role` that same role (ADR 0092). Never gives Admin to anyone
   * who did not have it.
   */
  ensureDefaults(): Promise<void>;
  /** The name of the role the person has, or null. */
  roleNameOf(userId: string): Promise<string | null>;
  /** The name of the default role. */
  defaultRoleName(): Promise<string | null>;
}

/**
 * The role a person has (ADR 0092): the one they were given, else the default role, which is never
 * Admin. A person who had a role before the install keeps it; a person who had none has the default.
 */
export async function roleOf(store: RolesStore, userId: string): Promise<string | null> {
  await store.ensureDefaults();
  return (await store.roleNameOf(userId)) ?? store.defaultRoleName();
}
