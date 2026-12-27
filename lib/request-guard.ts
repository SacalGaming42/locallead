/**
 * LocalLead has no login: whoever can reach the server can read and change everything. So it only answers
 * requests addressed to this computer, and refuses ones that another website makes the browser send.
 *  - Host must be localhost / 127.0.0.1 / [::1]. This also stops DNS rebinding (a hostile domain that
 *    resolves to 127.0.0.1). ALLOWED_HOSTS in .env adds names, for people who put it behind their own proxy.
 *  - A request that can change something must not come from another origin.
 */
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

function hostname(host: string): string | null {
  try {
    return new URL(`http://${host}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** Why a request is refused, or null when it is fine. */
export function refusal(method: string, headers: Headers, allowed = process.env.ALLOWED_HOSTS ?? ""): string | null {
  const host = headers.get("host") ?? "";
  const name = hostname(host);
  const extra = allowed.split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
  if (!name || ![...LOCAL_HOSTS, ...extra].includes(name))
    return "LocalLead only answers on this computer. Open http://localhost:3000 here.";

  if (method === "GET" || method === "HEAD") return null;
  if (headers.get("sec-fetch-site") === "cross-site") return "Requests from other websites are refused.";
  const origin = headers.get("origin");
  if (origin !== null) {
    let from: string | null = null;
    try {
      from = new URL(origin).host.toLowerCase();
    } catch {} // "null" and other opaque origins
    if (from !== host.toLowerCase()) return "Requests from other websites are refused.";
  }
  return null;
}
