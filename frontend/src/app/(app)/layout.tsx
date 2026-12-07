import { connection } from "next/server";
import { type ReactNode, Suspense } from "react";

import { RequireSession } from "@/features/auth";

/**
 * The signed-in area renders in the browser from the user's session, so there is no
 * static shell for Next.js to validate for instant navigation.
 */
export const instant = false;

/**
 * Marks the area as intentionally request-time (Cache Components would otherwise require
 * every dynamic route here to be prerenderable). Renders nothing.
 */
async function RequestTime() {
  await connection();
  return null;
}

/** Everything in this group needs a signed-in user. The API still authorizes every call. */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense>
      <RequestTime />
      <RequireSession>{children}</RequireSession>
    </Suspense>
  );
}
