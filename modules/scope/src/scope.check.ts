import { defineCheck } from "@repo/extension-sdk";

import { type RightRules, rightsWithoutScope } from "./adopt";
import { groupLinked, noGroupProblem } from "./group-link";
import { parseSettings, settingsFaults } from "./settings";

const FILE = "packages/neithly-com--scope/data/scope.json";
const TABLE_TYPES_FILE = "packages/db/src/table-types.ts";
const ROLES_FILE = "packages/neithly-com--permissions/data/permissions.json";
const PROFILES_FILE = "packages/neithly-com--profiles/data/profiles.json";

const json = (text: string | undefined): Record<string, unknown> | undefined => {
  if (text === undefined) return undefined;
  try {
    const value = JSON.parse(text) as unknown;
    return typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : undefined;
  } catch {
    // Not a document: the caller says it for the file it is checking, and skips this one.
    return undefined;
  }
};

/** The name the person gave a role or a profile; its id when the file holds none that can be read. */
const nameOf = (list: unknown, id: string) => {
  const found = Array.isArray(list)
    ? list.find((each) => (each as { id?: unknown })?.id === id)
    : undefined;
  const name = (found as { name?: unknown } | undefined)?.name;
  return typeof name === "string" ? name : id;
};

const idsOf = (list: unknown): string[] | undefined =>
  Array.isArray(list)
    ? list.flatMap((each) =>
        typeof (each as { id?: unknown })?.id === "string" ? [(each as { id: string }).id] : [],
      )
    : undefined;

/**
 * The check of the rules of this extension, run with the checks of the project (ADR 0092): what the
 * application would refuse to start on, and the rules it only closes (no column that says whose a row is
 * or which group it is in), with the same sentence as the warning at start, and the rights with no scope,
 * which give no row.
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
      return [
        {
          file: FILE,
          message: "data/scope.json is not valid JSON: the application will not start",
        },
      ];
    }
    const core = json(await project.read(ROLES_FILE));
    const roleIds = idsOf(core?.roles);
    const profilesFile = json(await project.read(PROFILES_FILE));
    const profileIds =
      profilesFile === undefined ? undefined : (idsOf(profilesFile.profiles) ?? []);
    const faults = settingsFaults(doc, roleIds, profileIds);
    const noGroup = await missingGroup((path) => project.read(path), text);
    const said = faults.map((fault) => {
      const path = fault.closed?.path ?? fault.line.split(":")[0];
      return {
        file: FILE,
        ...(path === undefined ? {} : { path }),
        message: fault.closed?.message ?? `${fault.line}: the application will not start`,
      };
    });
    const more = noGroup === undefined ? [] : [{ file: TABLE_TYPES_FILE, message: noGroup }];
    return [...said, ...unscoped(text, core, profilesFile), ...more];
  },
});

/**
 * One line for each right the core or Profiles grants and no scope narrows: it reaches no row. The Admin
 * is left out while it passes over the rules, and an id that is no role or profile grants nothing.
 */
function unscoped(
  scopeText: string,
  core: Record<string, unknown> | undefined,
  profilesFile: Record<string, unknown> | undefined,
) {
  if (core === undefined || !Array.isArray(core.tables)) return [];
  let settings;
  try {
    settings = parseSettings(scopeText);
  } catch {
    // Rules that do not parse are already said above, as what stops the application.
    return [];
  }
  const files = {
    tables: core.tables as string[],
    permissions: (core.rules ?? {}) as RightRules,
    profiles: (profilesFile?.rules ?? {}) as RightRules,
  };
  const roleIds = idsOf(core.roles) ?? [];
  const profileIds = idsOf(profilesFile?.profiles) ?? [];
  return rightsWithoutScope(files, settings).flatMap(({ holder, id, table, action }) => {
    const role = holder === "role";
    if (role && id === "r_admin" && core.adminBypass === true) return [];
    if (!(role ? roleIds : profileIds).includes(id)) return [];
    const who = `${holder} ${nameOf(role ? core.roles : profilesFile?.profiles, id)}`;
    return [
      {
        file: FILE,
        path: `${role ? "rules" : "profileRules"}.${table}.${id}.${action}`,
        message: `The ${who} may ${action} ${table} but has no scope on it: no row. Choose its rows in the Rights tab.`,
      },
    ];
  });
}

/** The rules say "group" and the table types of the project link no group, or nothing when it cannot be told. */
async function missingGroup(
  read: (path: string) => Promise<string | undefined>,
  scopeText: string,
) {
  const tableTypes = await read(TABLE_TYPES_FILE);
  // No file: the project has no table types yet, which is said by what asks for them, not here.
  if (tableTypes === undefined) return undefined;
  try {
    return noGroupProblem(parseSettings(scopeText), groupLinked(tableTypes));
  } catch {
    // Rules that do not parse are already said above, as what stops the application.
    return undefined;
  }
}
