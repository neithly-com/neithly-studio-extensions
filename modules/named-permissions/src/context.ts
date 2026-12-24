import { readFileSync } from "node:fs";

import { type NamedRules, parseRules } from "./rules";

/** Where the rules are, beside the code, unless `NAMED_PERMISSIONS_FILE` says otherwise. */
export const rulesPath = () =>
  process.env.NAMED_PERMISSIONS_FILE ??
  new URL("../data/named-permissions.json", import.meta.url).pathname;

/**
 * Reads the rules at start. A missing or invalid file throws: the application refuses to start,
 * because a file nobody can read must never be read as "no rules".
 */
export function loadRules(path = rulesPath()): NamedRules {
  return parseRules(readFileSync(path, "utf8"));
}
let cached: NamedRules | undefined;
/** The rules of this process, read once: a node run at each workflow step does not read the disk. */
export const rulesOnce = () => (cached ??= loadRules());
