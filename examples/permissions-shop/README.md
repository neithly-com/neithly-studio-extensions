# Example: a shop with the four permissions extensions

A small shop (clients, orders, deliveries, invoices) with ten people, to try **Permissions**, **Scope**,
**Profiles** and **Named permissions** together. It is data and four tables, not a whole project: you
build the project in the tool and add these files to it.

## What it shows

- Roles: Admin, Manager, Support, User (User is the default role). Admin passes every rule.
- Profiles: Seller, Courier, Accounting, given on top of a role.
- Scope: some people see all the rows of a table, some their group's, some only their own.
- A group tree: France, Paris, Lyon, Paris Nord.
- Named permissions, to ask for in a workflow or a route.

The ten people are in `seed.sql`: Alice is Admin, Bob Manager, Camille Support, the others User; the
profiles and groups are spread over them so that the Rights, Overview and Simulation tabs show something
different for each.

## Try it

1. In the console, create a project and add the four extensions to it (page Extensions of the project,
   on the branch `dev`). The tool writes their files as changes of that branch.
2. Copy `tables/*.table.ts` to `packages/db/src/tables/` of the project and export them from
   `packages/db/src/schema.ts` (`export * from "./tables/clients.table";`, and the same for the others).
   When Scope is added, mark `teams` as its table of Groups (Name: `name`, Parent: `parent_id`) and `memberships` as its table of
   Memberships (Person: `person_id`, Group: `group_id`).
3. Copy the four files of `data/` over the ones the extensions brought, in
   `packages/neithly-com--permissions/data/`, `…--profiles/data/`, `…--scope/data/` and
   `…--named-permissions/data/`.
4. Commit, then deploy Dev.
5. Fill the Dev database: `psql <Dev database url> -f seed.sql`. It empties these tables first, so use
   it on a Dev database only.
6. Open the Permissions pages of the project: the Rights tab (roles, profiles and scope per table), the
   Overview heat map, and the Simulation tab (choose a user or a group, see the rows counted on Dev).

The sign-in of the people is the `auth_users` table with the provider `demo`: they cannot sign in, they
exist to be simulated. When the table types of the project land, the people will be the rows of the
Users table you point the extensions at, and this seed will follow.
