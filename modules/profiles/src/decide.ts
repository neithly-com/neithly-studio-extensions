/** `allow` and `deny` are written decisions; `undefined` means nothing is written. */
export type Verdict = "allow" | "deny" | undefined;

/**
 * Whether a person may do an action on a table (ADR 0092). The role wins: if it says allow or deny,
 * that is the answer and the profiles are not read. Only when the role writes nothing do the
 * profiles decide: one `allow` among them opens, unless another profile writes `deny`, which wins
 * as the safer answer. Nothing written anywhere is a refusal.
 */
export function decide(role: Verdict, profiles: readonly Verdict[]): boolean {
  if (role !== undefined) return role === "allow";
  if (profiles.includes("deny")) return false;
  return profiles.includes("allow");
}
