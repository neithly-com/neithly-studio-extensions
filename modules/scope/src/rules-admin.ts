import { eq } from "drizzle-orm";

import { scopeConfig } from "./config.table";
import type { Db } from "./context";
import { isIdentifier } from "./identifier";
import type { Rule } from "./resolve";
import { checkRule, type RuleRefusal } from "./rules-check";
import { scopeRules } from "./rules.table";
import { scopeTables } from "./tables-protected.table";

export class RuleRefused extends Error {
  readonly reason: RuleRefusal | "not-protected" | "bad-name";
  constructor(reason: RuleRefusal | "not-protected" | "bad-name") {
    super(`Scope refuses this rule: ${reason}`);
    this.reason = reason;
  }
}

export function rulesAdmin(db: Db) {
  return {
    /** Protects a table: from then on a role with no rule on it has no row. */
    async protectTable(tableName: string, ownerColumn: string | null, groupColumn: string | null) {
      for (const name of [tableName, ownerColumn, groupColumn]) {
        if (name !== null && !isIdentifier(name)) throw new RuleRefused("bad-name");
      }
      await db
        .insert(scopeTables)
        .values({ tableName, ownerColumn, groupColumn })
        .onConflictDoUpdate({ target: scopeTables.tableName, set: { ownerColumn, groupColumn } });
    },
    /** Saves the rule of a role on a table, or refuses one the table or the groups cannot carry out. */
    async saveRule(roleId: string, tableName: string, rule: Rule) {
      const [table] = await db.select().from(scopeTables).where(eq(scopeTables.tableName, tableName));
      if (table === undefined) throw new RuleRefused("not-protected");
      const [config] = await db.select().from(scopeConfig).where(eq(scopeConfig.id, "main"));
      const refusal = checkRule(rule, {
        groupsOn: config !== undefined && config.groupSource !== "none",
        ownerColumn: table.ownerColumn,
        groupColumn: table.groupColumn,
      });
      if (refusal !== null) throw new RuleRefused(refusal);
      await db
        .insert(scopeRules)
        .values({ roleId, tableName, ...rule })
        .onConflictDoUpdate({
          target: [scopeRules.roleId, scopeRules.tableName, scopeRules.action],
          set: { scope: rule.scope, levels: rule.levels },
        });
    },
  };
}
