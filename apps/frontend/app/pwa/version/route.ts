import { NextResponse } from "next/server";

import { getBuildId } from "@/lib/build-id";

export const dynamic = "force-dynamic";

/**
 * The build the server is running now. An open page compares it with the build
 * it was rendered by (components/app-update-notice.tsx). Readable without a
 * session: the id is random and already present in every page's asset URLs.
 */
export function GET() {
  return NextResponse.json(
    { buildId: getBuildId() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
