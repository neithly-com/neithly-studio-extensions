/** What a profile says about being given or taken away with no one signed in. */
export interface ProfileCatalogue {
  /** The profile by name, or null when it does not exist. */
  find(name: string): Promise<{ id: string; autoGrant: boolean } | null>;
}

/** What changing who holds a profile needs of the database. */
export interface ProfileHolders {
  add(userId: string, profileId: string): Promise<void>;
  remove(userId: string, profileId: string): Promise<void>;
}

/**
 * The person signed in whose request runs the workflow, as the Permissions core knows them: their id,
 * whether their role is the Admin of the application, and the ids of the profiles their role
 * "can give" (a list an Admin or Dev of the tool sets in the rights file).
 */
export interface Caller {
  id: string;
  isAdmin: boolean;
  canGive: readonly string[];
}

export type Change = { done: true } | { done: false; status: 403 | 404; message: string };

/**
 * Giving or taking away a profile from a workflow (the blocks of the flowchart, ADR 0092). A user of
 * the application may do it, but never change the detail of the permissions. Two cases:
 * - a person is signed in: their role must list the profile in "can give" (the Admin of the
 *   application can give any), and they never change their own profiles;
 * - no one is signed in (an event, a schedule): the profile must be marked "can be given
 *   automatically" by an Admin or Dev of the tool.
 * The caller comes from the request, never from the input of the block. The database holds the id of
 * the profile, the block its name.
 */
export async function changeProfile(
  catalogue: ProfileCatalogue,
  holders: ProfileHolders,
  change: { action: "give" | "take"; userId: string; profile: string; caller: Caller | null },
): Promise<Change> {
  const profile = await catalogue.find(change.profile);
  if (!profile) return { done: false, status: 404, message: `No profile ${change.profile}` };
  const { caller } = change;
  if (caller) {
    if (caller.id === change.userId)
      return { done: false, status: 403, message: "A person cannot change their own profiles" };
    if (!caller.isAdmin && !caller.canGive.includes(profile.id))
      return {
        done: false,
        status: 403,
        message: `Your role cannot give or take away the profile ${change.profile}`,
      };
  } else if (!profile.autoGrant) {
    return {
      done: false,
      status: 403,
      message: `The profile ${change.profile} cannot be given or taken away without a signed-in person`,
    };
  }
  if (change.action === "give") await holders.add(change.userId, profile.id);
  else await holders.remove(change.userId, profile.id);
  return { done: true };
}
