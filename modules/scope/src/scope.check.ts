import { defineCheck } from "@repo/extension-sdk";

import { settingsFaults } from "./settings";

const FILE = "packages/neithly-com--scope/data/scope.json";
const ROLES_FILE = "packages/neithly-com--permissions/data/permissions.json";
const PROFILES_FILE = "packages/neithly-com--profiles/data/profiles.json";

const json = (text: string | undefined): Record<string, unknown> | undefined => {
  if (text === undefined) return undefined;
  try {
    const value = JSON.parse(text) as unknown;
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined;
  } catch {
    // Not a document: the caller says it for the file it is checking, and skips this one.
    return undefined;
  }
};

const idsOf = (list: unknown): string[] | undefined =>
  Array.isArray(list)
    ? list.flatMap((each) => (typeof (each as { id?: unknown })?.id === "string" ? [(each as { id: string }).id] : []))
    : undefined;

/**
 * The check of the rules of this extension, run with the checks of the project (ADR 0092): what the
 * application would refuse to start on, and the rules it only closes (no column that says whose a row is
 * or which group it is in, a table that is not in `tables`), with the same sentence as the warning at start.
 */
export default defineCheck({
  name: "scope",
  async run(project) {
    const text = await project.read(FILE);
    if (text === undefined) return [];
    let doc: unknown;
    try {
      doc = JSON.parse(text);
    } catch {
      return [{ file: FILE, message: "data/scope.json is not valid JSON: the application will not start" }];
    }
    const roleIds = idsOf(json(await project.read(ROLES_FILE))?.roles);
    const profilesFile = json(await project.read(PROFILES_FILE));
    const profileIds = profilesFile === undefined ? undefined : (idsOf(profilesFile.profiles) ?? []);
    return settingsFaults(doc, roleIds, profileIds).map((fault) => {
      const path = fault.closed?.path ?? fault.line.split(":")[0];
      return {
        file: FILE,
        ...(path === undefined ? {} : { path }),
        message: fault.closed?.message ?? `${fault.line}: the application will not start`,
      };
    });
  },
});
