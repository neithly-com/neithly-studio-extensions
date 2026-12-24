# Profiles

Business profiles (Seller, Courier, Accounting) on top of the roles of the Permissions extension
(ADR 0092 of `neithly-com/neithly-studio`). A person has **one role** and may have **several profiles**.

- **The profiles are a file of the project**, `data/profiles.json`, versioned with the code:
  each profile by name, with `autoGive` and its rights per table. Only "who has which profile"
  (`profiles_user_profiles`, by profile name) is in the database.
- **The role wins**, per table and action. When the role writes nothing, the profiles decide: the
  rights of the profiles add up; a profile can only grant, never refuse (`src/decide.ts`).
- **A profile that leaves the file** keeps its rows, gives nothing, and counts again if it comes back.
- **Removing this extension never opens anything**: the role alone decides again.
- **Giving or taking a profile from a workflow** works only on a profile with `autoGive`, set by an
  Admin or Dev of the tool; changing rights by hand is theirs alone (`src/change-profile.ts`).

In a flowchart: "Check a profile", "People of a profile". In code: `hasProfile`, `profilesOf`.

Status: the file format and its check, the decision rule, the change rule and the two reading
blocks. Still to come: the blocks "Give a profile" and "Take a profile away" (they need the caller
in the node context), the screens (ui@1 list component and the slots of the core), and loading the
file at start (the core reads `data/` and refuses to start on an invalid file). Needs the
Permissions core (dependency declared once manifests allow `requires`).
