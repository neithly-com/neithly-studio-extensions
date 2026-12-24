/** What the answer needs of the database: a fake one tests the rules without any. */
export interface RolesStore {
  /** Makes Admin and the default role if they are not there yet. */
  ensureDefaults(): Promise<void>;
  /** The name of the role the person has, or null. */
  roleNameOf(userId: string): Promise<string | null>;
  /** The name of the default role. */
  defaultRoleName(): Promise<string | null>;
  /** True when the person was first seen after the roles were installed. */
  isNewSinceInstall(userId: string): Promise<boolean>;
}

/**
 * The role a person has (ADR 0092). A person who has a row has that role. A person who has none gets
 * the default role only if they came after the installation: a person who was there before has no
 * role until someone gives one, as before, so installing this never opens a route to them.
 */
export async function roleOf(store: RolesStore, userId: string): Promise<string | null> {
  await store.ensureDefaults();
  const given = await store.roleNameOf(userId);
  if (given !== null) return given;
  return (await store.isNewSinceInstall(userId)) ? store.defaultRoleName() : null;
}
