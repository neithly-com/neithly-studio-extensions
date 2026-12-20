import { randomBytes, timingSafeEqual } from "node:crypto";

/** The cookie that ties the callback to the browser that started the sign-in. */
export const STATE_COOKIE = "github_auth_state";

/** A state for one sign-in, and the cookie that keeps it ten minutes, for the callback only. */
export function newState(secure: boolean) {
  const state = randomBytes(24).toString("base64url");
  const cookie = [
    `${STATE_COOKIE}=${state}`,
    "Path=/auth/github",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=600",
    ...(secure ? ["Secure"] : []),
  ].join("; ");
  return { state, cookie };
}

/** The cookie header that forgets the state once used. */
export const clearedState = `${STATE_COOKIE}=; Path=/auth/github; HttpOnly; SameSite=Lax; Max-Age=0`;

/** Whether the state GitHub sends back is the one of this browser's cookie. */
export function stateMatches(cookieHeader: string | undefined, state: string | undefined) {
  const cookie = (cookieHeader ?? "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${STATE_COOKIE}=`))
    ?.slice(STATE_COOKIE.length + 1);
  if (!cookie || !state) return false;
  const a = Buffer.from(cookie);
  const b = Buffer.from(state);
  return a.length === b.length && timingSafeEqual(a, b);
}
