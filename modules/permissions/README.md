# Permissions

The roles of an application, and what each role may do on each table. It is the core of the
permission extensions (ADR 0092 of `neithly-com/neithly-studio`): Scope and Named permissions
plug into it, and Profiles will after the release.

- **The rules are a file**, `data/permissions.json`, versioned with the project. Every role has a
  stable id (`r_7k2f`) and a name that can be renamed. Only the Admins and the Devs of the tool
  change what a role allows.
- **The database holds who has which role**, by role id: `permissions_user_roles`.
  This is a table of the extension, not a column of your table of people (the type Users), on
  purpose: a role in your own table could be changed by any route or workflow that edits a person, and
  so be taken by someone who may not give it. The role stays where only this extension writes it.
- **Admin** is a system role: it always exists. **User** is the default role, empty; a default
  role always exists and is never Admin.
- **One role per person, kept in the table of people of the project** (the table of type Users): the
  role is tied to the person's row and goes with it when the row is deleted. A role cannot be given to
  someone who has no row yet: create the row first.
- **Old roles.** People who had a role in `auth_users.role` keep it, by name, once, at the first
  start; everyone else has the default role. Two limits to know when you install it on a project that
  already has people:
  - a role of a person who has **no row** in the table of people is not taken over (it is said in the
    log, once, with how many), and it is not tried again later;
  - if the ids of `auth_users` and those of your table of people **do not match** (say `auth_users`
    holds text ids and your table counts 1, 2, 3), none of the old roles is taken over.
  In both cases `auth_users.role` is left as it was, so nothing is lost: give those roles again, by
  hand or with the block "Give a role".
- **Roles form a tree** under Admin. A person of a role may give and take away the roles placed
  below it, never its own, one above it, or one on another branch; Admin is given by an Admin alone;
  no one changes their own role; the last Admin is never taken away.
- **A right that is not written is refused.** An invalid or missing file makes the application
  refuse to start: nothing is ever opened by an error.

These roles are the ones of the generated application, not those of the tool's own accounts.

Status: the file, the roles provider (`api.roles@1`) and the rules for giving a role. The screens,
the rights per table and the flowchart blocks come next.
