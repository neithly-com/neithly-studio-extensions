# Scope

Which **rows** a person sees or changes: all of them, those of their group, or their own. It is one of
the permission extensions (ADR 0092 of `neithly-com/neithly-studio`) and needs the **Permissions** core,
whose roles it reads. It never opens more than the core allows: a table that Scope protects is closed to
a role with no rule on it, and removing Scope closes, never opens.

## How a rule reads

A rule is made for a **role** on a **protected table**:

- the scope of the **line** (`row`): `all`, `group` or `own`;
- optionally one scope per **action** (`read`, `create`, `update`, `delete`), which wins over the line.
  Without its own, an action takes the scope of the line. Nothing written is closed.
- With `group`, the **levels** (at most 3): `0` is their own group (**n**), `+x` their group and the
  sub-groups down to x levels below (**n+x**), `-x` their group and the groups up to x levels above
  (**n−x**).

A protected table says whose a row is: an **owner column** (the id of the person) and/or a **group
column**. A scope the table cannot say is refused when the rule is saved, and closed if it got there
anyway. An Admin (a system role) passes over the rules. A person with no role has no row.

## Where the groups come from

`scope_config` says so, once: no group (and "group" is not offered); a **column of the table of the
people** (`peopleTable`, `peopleIdColumn`, `peopleGroupColumn`); or **a table of groups**
(`scope_user_groups`, several groups for a person). With the hierarchy on, a group may have a parent
(`scope_groups.parent_id`): no cycle, at most 10 levels below a root (the rules still ask for n±x up to 3), checked in a transaction under a
lock. The package keeps a table of paths (`scope_group_paths`), so that n±x is one indexed read.

## In code

```ts
import { scopeFor } from "./scope";

const scope = scopeFor(db);
const mine = await db.select().from(orders).where(await scope.scoped(orders, user)); // read
await db.update(orders).set(patch).where(and(eq(orders.id, id), await scope.scoped(orders, user, "update")));
if (!(await scope.inScope(orders, user, "delete", id))) throw new NotFoundException();
if (!(await scope.canWrite(orders, user, "create", { ownerId: user.id, title }))) throw new ForbiddenException();
```

`scoped` is asynchronous (the groups of a person come from the database, once per call), unlike the
`scoped` of the core. `scopeOf` says `all`, `group`, `own` or `none`.

## Speed

Measured on PostgreSQL 16, 2 and 10 million rows (and, for a tree 10 levels deep of 2 047 groups and 20 481 paths on 2 million rows: the groups of a person in 0.05 to 0.07 ms, a page of 50 in 0.3 ms with an index, an exact count of 14 600 rows in 56 ms): with the scope column indexed a page costs under 7 ms;
without an index "their own" takes 283 ms a page at 2 million rows. `missingIndexes(db)` lists the
protected tables of 100 000 rows or more whose scope column starts no index, for the check of the project.
The groups are resolved once per request (0.08 ms) from the table of paths: never by a recursion at each
call, which measured three times slower.

## Tests

`src/*.test.ts` run without a database. `integration/*.db-test.ts` run against a PostgreSQL
(`scripts/integration-setup.sh`, then `PGURL=… node --import ./scripts/resolve-ts.mjs --test …`): they prove
that a row out of scope is not read, not changed and not deleted.

## Screens

`screens/scope.screen.json` (the page "Scope": where the groups come from and the hierarchy) with its
texts by key in `locales/en.json` and `locales/fr.json` (ADR 0090). It writes the document
`data/scope.json`. **Not wired yet:** the rules and the groups live in the tables above, and the
vocabulary `ui@1` has no matrix or table editor, so the choice of a scope per role, table and action
(the pastilles of the mockups) is not drawable yet. See the PR.

Status: the data, the rules, the queries and the settings page. The flowchart blocks and the profiles' side come next.
