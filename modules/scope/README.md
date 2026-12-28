# Scope

Which **rows** a person sees or changes: all of them, those of their group, or their own. It is one of
the permission extensions (ADR 0092 of `neithly-com/neithly-studio`) and needs the **Permissions** core,
whose roles it reads. It never opens more than the core allows: from the moment Scope is added, every table
the rights of Permissions protect (`tables` of `data/permissions.json`) is closed to a role or a profile
with no scope written for it, whether or not anyone else has one, and removing Scope closes, never opens.

## Where the rules live

`data/scope.json` is a **file of the project**, like the one of the core: versioned with the code, it goes
from Dev to Production by a merge. It is read at start; a file that is invalid or missing refuses to start the
application, and nothing is ever opened by an error. Roles are keyed by their **stable id** in
`data/permissions.json` (`r_7k2f`), so a renamed role loses no one. The groups are tables of the project (ADR 0100); the database of
Scope has no table of its own.

```json
{
  "version": 1,
  "ownerColumn": "owner_id",
  "groupColumn": "group_id",
  "tables": { "legacy_orders": { "ownerColumn": "created_by" } },
  "rules": {
    "orders": {
      "r_manager": { "row": "group+1", "read": "all" },
      "r_seller": { "row": "own" }
    }
  }
}
```

## How a rule reads

A rule is made for a **role** (or a profile) on a **protected table**:

- the scope of the line (`row`): `all`, `group` or `own`;
- optionally one scope per **action** (`read`, `create`, `update`, `delete`), which wins over the line.
  Without its own, an action takes the scope of the line. Nothing written is closed.
- With `group`, the **levels** (at most 3): `0` is their own group (**n**), `+x` their group and the
  sub-groups down to x levels below (**n+x**), `-x` their group and the groups up to x levels above
  (**n−x**).

A protected table says whose a row is: an **owner column** (the id of the person) and/or a **group
column**. They are two settings of the Scope tab, **one name each, the same on every table**
(`ownerColumn`, `groupColumn` in `data/scope.json`, shipped as `owner_id` and `group_id`: a project whose
tables use those names has nothing to set); `tables.<table>` is only for a table whose columns are named
otherwise, written by hand (an existing database), and it wins for that table. A table needs no rule to be
protected: with none, it gives no row, and `all` is what gives every row.

A rule that needs a column the table cannot give is **closed**: no row to read, change, delete or create,
and nothing opens. The application still starts and says why in its log, once at start: the column is not in
the table, its type is not the type of the id it must hold (a person's, a group's), or no column is set at all.
The database is read once at start: a column added later is seen after a restart, which a deploy does; if the
database cannot answer, every such rule stays closed until it can. `check` of the project reads the files only
(`data/scope.json`, and `packages/db/src/table-types.ts` as text): it says a rule with no column set, a column
name the database cannot have, and a rule on "group" when no group is linked to the people (no column
"Group", no table of memberships), which the log also says at start; a column missing from the database is
said by the log only. Any other fault of
the file (unreadable, unknown scope, unknown role) still stops the application from starting.

A person with no role, or a role with no
rule, has no row. The core works out whether the person is an Admin and whether "Admin passes over" is on,
and hands Scope `bypass`: Scope never reads the roles itself.

## Blocks and code

Two read-only blocks, allowed in any workflow (mockups 11 and 12 of the owner): **Group of a person**
(`userId` → `groupIds`, empty without a person) and **Row in scope** (person, table, action, row id →
`inScope`; false with no person, no rule, no row, a table with no single primary key; it answers by the
rules only, the Admin bypass stays the core's). In code, the same through the `scope` service
(`scopeOf`, `filterFor`).

## For other extensions

`filterServiceFor(db, settings)` gives `filterFor({ userId, table, scope })`: the rows a person reaches under a
scope code (`own`, `group+1`…) given by an extension that holds its own scopes, such as the named permissions.
It reads the table's columns and the groups, not the rules of the roles. Any table is narrowed, with rules or
not: only `all` gives every row, and a code that is not one is closed. The `scope` service also looks up the
column a code reads in the database, so that a table without it gives no row, with a line in the log. How it
is lent to the other extensions (the services of the application) is the core's to decide.

## Adding Scope to a project that has rights

Adding Scope closes at once: every right already granted reaches no row until its scope is written, `all`
included. The check of the project names each one, role or profile by its name, the action and the table:

```
The role Manager may read orders but has no scope on it: no row. Choose its rows in the Rights tab.
```

It reads the rights of Permissions and of Profiles, and leaves the Admin out while it passes over the rules.
Choosing "Allowed" in the grid does not write a scope: the person chooses the rows in the same cell. Nothing
writes `all` for the existing rights when Scope is added.

**Limit: named permissions given before Scope.** Without Scope, the only grant of a named permission is
`all`, and it stays `all` once Scope is added: that permission keeps every row until its scope is changed
in the Named permissions tab (neithly-studio#2543). The check does not name it.

## Where the groups come from

From the tables of the project that are linked to Scope when it is added (ADR 0100), never from a file:

- a table of type **Groups** (`src/groups.type.ts`): a Name column and an optional **Parent** column. The
  project marks its own table (its teams, its offices) or lets Scope make one in the add window;
- an optional column **Group** on the table of type Users (`src/people.ts`): one group per person;
- or a table of type **Memberships** (`src/memberships.type.ts`, optional), several groups per person: both columns link to rows of the project and go with
  them (a deleted person or group leaves no row, and a person made again takes back no group). That holds for
  the table Scope makes. A table the project marks itself keeps its own keys, and a row that names a deleted
  group gives nothing: a group is read only while it is still a row of the table of groups.

The source is read at each request: the column Group if it is linked, else the table of memberships, else no
group (a rule on the group is closed). The hierarchy is the column Parent: the levels n+x and n-x (up to 3)
are read one level at a time, with at most three small queries on the table of groups, so a cycle in the
data cannot loop. Put an index on the Parent column of a big table of groups.

## In code

The core exports the three functions an application calls, the same with or without Scope, all
asynchronous: `scoped(table, user, action = "read")`, `inScope(table, user, action, id)` and
`canWrite(table, user, action, values)`. Scope fills the hook `permissions.scope@1` with
`resolverFor(db, settings)`: `resolve({ userId, roleId, table, action, bypass, grantedBy })` gives `all`, `none`,
`own(column, userId)` or `group(column, groups)`. `conditionOf`, `rowInDecision` and `valuesInDecision`
turn that answer into the condition of a query, the check of one row and the check of the values of a
write: the core builds its functions with them.

```ts
await db
  .update(orders)
  .set(patch)
  .where(and(eq(orders.id, id), await scoped(orders, user, "update")));
```

## Speed

Measured on PostgreSQL 16, 2 and 10 million rows (an earlier design kept a table of paths for the groups; Scope no longer has one, see below): with the scope column indexed a page costs under 7 ms;
without an index "their own" takes 283 ms a page at 2 million rows. `missingIndexes(db, settings)` lists the
protected tables of 100 000 rows or more whose scope column starts no index, for the check of the project.
The groups are resolved once per request, one small read per level (at most 3) on the table of groups of
the project: never a recursion at each call, which measured three times slower. The reads compare the
columns as they are, so the primary key of the groups and an index on Parent serve them; keep that index
on a large table of groups.

## Tests

`src/*.test.ts` run without a database. `integration/*.db-test.ts` run against a PostgreSQL
(`scripts/integration-setup.sh`, then `PGURL=… node --import ./scripts/resolve-ts.mjs --test …`): they prove
that a row out of scope is not read, not changed and not deleted.

## Screens

- `screens/scope.screen.json`: the page "Scope" (where the groups come from, the hierarchy).
- `screens/scope-cell.screen.json`: at `permissions#matrix.cell@1`, a `choice-group` in the menu of each right of
  the grid of the core. It writes one value, the scope code, in `data/scope.json` at
  `rules.{row}.{column}.{field}` (table, role id, action: the order of the file of the core) and its mark shows on the icon: `●` all,
  `▲` group (n, n±x), `■` their own. The scope comes from Scope, not from the core.

- `screens/scope-row.screen.json`: at `permissions#matrix.row@1`, the same choice for the scope of the whole
  line of a role and a table (the pastille), written at `rules.{row}.{column}.row`.

Their texts are keys of `locales/en.json` and `locales/fr.json` (ADR 0090); all pass the check of the
screens branch with no error and no warning.

A scope is one value, a **code**: `all`, `own`, `group` (n), `group+1` to `group+3` (n+x), `group-1` to
`group-3` (n−x).

Status: the rules file, the resolver, the groups and their tree, the queries, the screens, the hook
and the flowchart blocks (`group-of-person`, `row-in-scope`).
