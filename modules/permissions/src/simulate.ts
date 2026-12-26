import { type Access, accessSafely, type Services } from "./access";
import { ACTIONS, ADMIN_ID, type Action, type Permissions } from "./permissions-file";

/** What the simulation of the tool asks (`api.simulation@1`): a role, some profiles, maybe a person. */
export interface SimulationInput {
  role: string;
  profiles: string[];
  person?: string | undefined;
}

type Answer = "yes" | "no" | "depends";

/** The part of an answer the console draws for a table (the closed schema of the tool cuts the rest). */
export interface SimulatedRow {
  table: string;
  count: "depends";
  visible: null;
  total: null;
  actions: Record<Action, Answer>;
  from?: Partial<Record<Action, string>>;
  refused?: Action[];
}

const answerOf = (access: Access): Answer => (access.allowed ? "yes" : "no");

/**
 * What a role, some profiles and maybe one person could do on each protected table, with the same
 * `accessOf` the routes and the blocks use, so the screen never says what the rules do not do
 * (ADR 0092). It reads and writes nothing.
 *
 * With a person, the profiles and the scope that are really theirs are asked: the answer is exact.
 * Without one, only the role is known: an action the role does not decide and that profiles could
 * grant is `depends`, and so is any action once the rules are narrowed by Scope, since the rows
 * reached turn on the person. A role that is not in the file is an error, not an empty answer.
 * Counting rows is not done here: `count` is `depends` and `visible` and `total` are null.
 */
export async function simulatePermissions(
  file: Permissions,
  services: Services,
  input: SimulationInput,
): Promise<{ rows: SimulatedRow[] }> {
  const entry = file.roles.find((role) => role.id === input.role);
  if (!entry) throw new Error(`The role ${input.role} is not in the rules`);
  const role = { id: entry.id, bypass: file.adminBypass && entry.id === ADMIN_ID };
  const person = input.person;
  const rows: SimulatedRow[] = [];
  for (const table of file.tables) {
    const actions = {} as Record<Action, Answer>;
    const from: Partial<Record<Action, string>> = {};
    const refused: Action[] = [];
    for (const action of ACTIONS) {
      const verdict = file.rules[table]?.[role.id]?.[action];
      if (verdict === "denied") refused.push(action);
      if (person !== undefined) {
        const access = await accessSafely(file, role, services, person, table, action);
        actions[action] = answerOf(access);
        if (access.allowed && !access.bypass) {
          from[action] = access.grantedBy.by === "role" ? "role" : (access.grantedBy.profileIds[0] ?? "role");
        }
        continue;
      }
      // No person: the role alone, with the services that need one answered as "all rows".
      const open: Services = {
        scope: file.scoped ? { scopeOf: async () => ({ kind: "all" }) } : undefined,
      };
      const access = await accessSafely(file, role, open, "", table, action);
      const couldDepend =
        !role.bypass && file.tables.includes(table) && verdict === undefined && input.profiles.length > 0;
      actions[action] = access.allowed ? (file.scoped && !role.bypass && file.tables.includes(table) ? "depends" : "yes") : couldDepend ? "depends" : "no";
      if (access.allowed && !access.bypass) from[action] = "role";
    }
    rows.push({
      table,
      count: "depends",
      visible: null,
      total: null,
      actions,
      ...(Object.keys(from).length > 0 ? { from } : {}),
      ...(refused.length > 0 ? { refused } : {}),
    });
  }
  return { rows };
}
