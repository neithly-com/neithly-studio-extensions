# Permissions

The roles of an application, and what each role may do on each table. It is the core of the
permission extensions (ADR 0092 of `neithly-com/neithly-studio`): Scope, Profiles and Named
permissions plug into it.

- **Admin** is made by the extension. It is a system role: it cannot be deleted.
- **User** is made too, empty, and is the default role of a new person. A default role always
  exists and is never Admin.
- **One role per person.** A person who was already in the application when this was installed has
  no role until someone gives one: installing it opens nothing.
- **A right that is not written is refused.** Removing this extension is refused while tables are
  protected, and never opens anything.

These roles are the ones of the generated application, not those of the tool's own accounts.

Status: the tables and the roles provider (`api.roles@1`). The screen, the rights per table and the
flowchart blocks come next.
