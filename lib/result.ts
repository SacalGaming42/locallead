/**
 * What a server action returns when it can fail with a message for the user. Thrown errors don't work for that:
 * the production build replaces their message with a generic one. Client-safe.
 */
export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** The value, or an Error carrying the action's message (for callers that already use try / catch). */
export function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(r.error);
  return r.value;
}
