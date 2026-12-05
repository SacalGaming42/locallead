/**
 * Browser helpers: download a file from /api/export, or a Blob built in the page. Client-only.
 */

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** POST /api/export and save the response. Returns the X-Item-Count header (leads exported). */
export async function downloadExport(body: Record<string, unknown>): Promise<number> {
  const res = await fetch("/api/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j.error ?? `Export failed (${res.status})`);
  }
  const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "locallead-export";
  saveBlob(await res.blob(), name);
  return Number(res.headers.get("X-Item-Count") ?? 0);
}
