/** What the answers need of the database: a fake one tests the rules without any. */
export interface ProfilesStore {
  /** The names of the profiles a person holds. */
  profileNamesOf(userId: string): Promise<string[]>;
  /** The ids of the people who hold a profile; null when the profile does not exist. */
  peopleOf(profileName: string): Promise<string[] | null>;
}

/** The profiles of a person, sorted by name; a person without any has none. */
export async function profilesOf(store: ProfilesStore, userId: string): Promise<string[]> {
  return (await store.profileNamesOf(userId)).toSorted();
}

/** Whether a person holds a profile. A profile that does not exist is held by no one. */
export async function hasProfile(
  store: ProfilesStore,
  userId: string,
  profile: string,
): Promise<boolean> {
  return (await store.profileNamesOf(userId)).includes(profile);
}

/** The people who hold a profile; a profile that does not exist has none. */
export async function peopleOfProfile(store: ProfilesStore, profile: string): Promise<string[]> {
  return (await store.peopleOf(profile)) ?? [];
}

/**
 * How many people lose a profile when it is deleted, for the confirmation. Deleting only takes the
 * profile and its rights away from them: it never gives anyone more.
 */
export async function removalImpact(store: ProfilesStore, profile: string): Promise<number> {
  return (await peopleOfProfile(store, profile)).length;
}
