import type { ReactNode } from "react";

import { WorkspaceShell } from "@/features/workspace";

/** Rendered in the browser once the session is known (see ../../layout.tsx). */
export const instant = false;

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <WorkspaceShell>{children}</WorkspaceShell>;
}
