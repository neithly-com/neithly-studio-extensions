/** What a profile says about being given or taken away without a person doing it by hand. */
export interface ProfileCatalogue {
  /** The profile by name, or null when it does not exist. */
  find(name: string): Promise<{ autoGrant: boolean } | null>;
}

/** What changing who holds a profile needs of the database. */
export interface ProfileHolders {
  add(userId: string, profile: string): Promise<void>;
  remove(userId: string, profile: string): Promise<void>;
}

export type Change = { done: true } | { done: false; status: 403 | 404; message: string };

/**
 * Giving or taking away a profile from a workflow (the blocks of the flowchart, ADR 0092). Changing
 * rights by hand is for the Admins and Devs of the tool only, so a block works only on a profile that
 * an Admin or Dev of the tool marked "can be given automatically". That holds with or without a
 * signed-in person, because the rule is about the profile, never about who runs the workflow. With a
 * signed-in person, they cannot change their own profiles. The caller comes from the request, never
 * from the input of the block.
 */
export async function changeProfile(
  catalogue: ProfileCatalogue,
  holders: ProfileHolders,
  change: { action: "give" | "take"; userId: string; profile: string; callerId: string | null },
): Promise<Change> {
  const profile = await catalogue.find(change.profile);
  if (!profile) return { done: false, status: 404, message: `No profile ${change.profile}` };
  if (!profile.autoGrant)
    return {
      done: false,
      status: 403,
      message: `The profile ${change.profile} cannot be given or taken away automatically`,
    };
  if (change.callerId !== null && change.callerId === change.userId)
    return { done: false, status: 403, message: "A person cannot change their own profiles" };
  if (change.action === "give") await holders.add(change.userId, change.profile);
  else await holders.remove(change.userId, change.profile);
  return { done: true };
}
