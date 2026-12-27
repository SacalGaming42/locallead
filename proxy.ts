import { NextResponse, type NextRequest } from "next/server";
import { refusal } from "@/lib/request-guard";

/** Runs before every page, server action and API route: see lib/request-guard.ts. */
export function proxy(request: NextRequest) {
  const why = refusal(request.method, request.headers);
  return why ? new NextResponse(why, { status: 403 }) : NextResponse.next();
}

export const config = {
  // /api/import checks itself: Next buffers request bodies that pass through a proxy and cuts them at 10 MB,
  // which would break importing a large backup.
  matcher: ["/((?!api/import|_next/static|_next/image|favicon.ico).*)"],
};
