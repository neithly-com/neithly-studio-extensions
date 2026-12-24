# Profiles

Business profiles (Seller, Courier, Accounting) on top of the roles of the Permissions extension
(ADR 0092 of `neithly-com/neithly-studio`). A person has **one role** and may have **several profiles**.

- **The role wins**, per table and action. When the role writes nothing, the profiles decide: the
  rights of the profiles add up, and a profile that denies beats one that allows (`src/decide.ts`).
- **Deleting a profile** takes it from its people; they can only do less. The console says how many.
- **Removing this extension never opens anything**: the role alone decides again.

In a flowchart: "Has a profile", "People of a profile". In code: `hasProfile`, `profilesOf`.

Status: tables, the decision rule and the two reading blocks. Needs the Permissions core
(dependency declared once manifests allow `requires`). Still to come: the screen (after the
extension screen format), "Give a profile" and "Take a profile away" (they need the caller
rules of the ADR and a mockup), and the link with Permissions' rights.
