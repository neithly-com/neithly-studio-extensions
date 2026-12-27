/**
 * The calls `can("a.b", person, { id })` and `assertCan(…)` of a file, read by their arguments: the
 * name, and whether the third argument (the options) holds an `id`. The second argument is the
 * person, so `can("a.b", user.id)` has no row even though `id` is written in it.
 */
export interface CodeCall {
  name: string;
  hasId: boolean;
}

const START = /\b(?:assertCan|can)\(\s*"([a-z][a-z0-9_.]*)"/g;

/** The top-level arguments of a call that starts after its `(`, or undefined if it never closes. */
function argumentsFrom(code: string, from: number): string[] | undefined {
  const found: string[] = [];
  let depth = 0;
  let start = from;
  let quote: string | undefined;
  for (let at = from; at < code.length; at++) {
    const char = code[at]!;
    if (quote !== undefined) {
      if (char === "\\") at++;
      else if (char === quote) quote = undefined;
    } else if (char === '"' || char === "'" || char === "`") {
      quote = char;
    } else if (char === "(" || char === "{" || char === "[") {
      depth++;
    } else if (char === ")" || char === "}" || char === "]") {
      if (depth === 0) {
        found.push(code.slice(start, at));
        return found;
      }
      depth--;
    } else if (char === "," && depth === 0) {
      found.push(code.slice(start, at));
      start = at + 1;
    }
  }
  return undefined;
}

export function readCalls(code: string): CodeCall[] {
  return [...code.matchAll(START)].flatMap((match) => {
    const args = argumentsFrom(code, match.index + match[0].length);
    if (args === undefined) return [];
    // args[0] is what follows the name up to its comma (empty), args[1] the person, args[2] the options.
    return [{ name: match[1]!, hasId: /\bid\b/.test(args[2] ?? "") }];
  });
}
