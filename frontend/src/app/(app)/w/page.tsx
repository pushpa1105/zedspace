import { WorkspaceHome } from "@/features/workspace";

/** Client-rendered from the session: no static shell to validate. */
export const instant = false;

export default function Page() {
  return <WorkspaceHome />;
}
