"use client";

import { useEffect } from "react";

import { Dialog } from "@/components/ui/dialog";

import {
  type Access,
  type PageNode,
  pageTitle,
  refreshMembers,
  setGrant,
  updatePage,
  useGrants,
  useMembers,
} from "./data";
import { GroupSharing } from "./groups";

const LEVELS: Record<Access, string> = {
  view: "Can view",
  comment: "Can comment",
  edit: "Can edit",
  full: "Full access",
};
const field = "h-9 rounded-md border border-input bg-transparent px-2 text-sm";

/**
 * Who can see a page, in plain words, and per-person sharing. Only rendered for people
 * with full access; the API enforces the same rule.
 */
export function ShareDialog({
  page,
  currentUserId,
  open,
  onClose,
}: {
  page: PageNode;
  currentUserId: string;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} title={`Share “${pageTitle(page)}”`}>
      <Sharing page={page} currentUserId={currentUserId} />
    </Dialog>
  );
}

function Sharing({ page, currentUserId }: { page: PageNode; currentUserId: string }) {
  const { data: members } = useMembers(page.workspaceId);
  const { data: grants } = useGrants(page.id);
  // People may have joined since the list was last loaded.
  useEffect(() => void refreshMembers(page.workspaceId), [page.workspaceId]);
  const isPrivate = page.visibility === "private";
  const grantOf = (userId: string) => grants?.find((grant) => grant.userId === userId);
  const others = members?.filter((member) => member.userId !== currentUserId) ?? [];
  const shared = grants?.length ?? 0;

  return (
    <>
      <div className="grid gap-1.5">
        <label htmlFor="share-visibility" className="text-sm font-medium">
          General access
        </label>
        <select
          id="share-visibility"
          className={field}
          value={page.visibility}
          onChange={(event) =>
            void updatePage(page, {
              visibility: event.target.value as PageNode["visibility"],
            })
          }
        >
          <option value="workspace">Everyone in the workspace</option>
          <option value="private">Private</option>
        </select>
        <p role="status" className="text-sm text-muted-foreground">
          {isPrivate
            ? `Only you${shared ? ` and the ${shared} ${shared === 1 ? "person" : "people"} below` : ""} can open this page and its sub-pages. Admins cannot.`
            : "Every member can open and edit this page and its sub-pages. Guests only if listed below."}
        </p>
      </div>

      <div className="grid gap-1.5">
        <h3 className="text-sm font-medium">People</h3>
        <ul className="grid max-h-64 gap-1 overflow-y-auto">
          {others.map((member) => {
            // Members already edit shared pages; a grant only matters above that or on private pages.
            const inherits = !isPrivate && member.role !== "guest";
            const grant = grantOf(member.userId);
            const from = grant?.inheritedFrom;
            return (
              <li key={member.userId} className="flex items-center gap-3 py-1 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{member.displayName}</span>
                  <span className="block truncate text-muted-foreground">
                    {member.email} · {member.role}
                  </span>
                  {from && (
                    <span className="block truncate text-xs text-muted-foreground">
                      {LEVELS[grant.level]} through “{pageTitle(from)}”
                    </span>
                  )}
                </span>
                <select
                  aria-label={`Access for ${member.displayName}`}
                  className={field}
                  value={from ? "" : (grant?.level ?? "")}
                  onChange={(event) =>
                    void setGrant(
                      page.id,
                      member.userId,
                      (event.target.value || null) as Access,
                    )
                  }
                >
                  <option value="">
                    {from
                      ? "From the parent page"
                      : inherits
                        ? "Workspace access"
                        : "No access"}
                  </option>
                  {Object.entries(LEVELS).map(([level, label]) => (
                    <option key={level} value={level}>
                      {label}
                    </option>
                  ))}
                </select>
              </li>
            );
          })}
        </ul>
        {others.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Nobody else is in this workspace yet. Invite people from the sidebar.
          </p>
        )}
      </div>
      <GroupSharing page={page} />
    </>
  );
}
