/**
 * Which rows a person reaches, as the Scope extension says it. A leaf is one rule of Scope, `any`
 * is the union of what several profiles grant, `all` and `none` are the two ends.
 */
export type ScopeFilter =
  | { kind: "all" }
  | { kind: "none" }
  | { kind: "own"; column: string; userId: string }
  | { kind: "group"; column: string; groups: readonly string[] }
  | { kind: "any"; of: readonly ScopeFilter[] };

/**
 * What Scope gives when it is installed (it fills `Symbol.for("neithly.scope")` of the services):
 * the filter for a person on a table, in `own` or `group`. `null` when it cannot say, which closes.
 */
export interface ScopeSource {
  filterFor(request: {
    userId: string;
    table: string;
    /** A code of Scope: `own`, `group`, `group+2`, `group-1`… */
    scope: string;
  }): Promise<ScopeFilter | null> | ScopeFilter | null;
}

/** The union of filters: `all` wins, `none` adds nothing, and what is left is read as "any of". */
export function anyOf(filters: readonly ScopeFilter[]): ScopeFilter {
  const kept: ScopeFilter[] = [];
  for (const filter of filters) {
    if (filter.kind === "all") return filter;
    if (filter.kind === "none") continue;
    kept.push(...(filter.kind === "any" ? filter.of : [filter]));
  }
  if (kept.length === 0) return { kind: "none" };
  return kept.length === 1 ? kept[0]! : { kind: "any", of: kept };
}
