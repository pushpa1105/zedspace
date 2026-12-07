"use client";

import { type FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { api, ApiError } from "@/lib/api";
import { refresh, useQuery } from "@/lib/query";

import { type Access, type Member, type PageNode, refreshPages } from "./data";

interface Group {
  id: string;
  name: string;
  memberIds: string[];
}
interface GroupGrant {
  groupId: string;
  level: Access;
}
const LEVELS: Record<Access, string> = {
  view: "Can view",
  comment: "Can comment",
  edit: "Can edit",
  full: "Full access",
};
const groupsPath = (workspaceId: string) => `/workspaces/${workspaceId}/groups`;
const useGroups = (workspaceId: string | null) =>
  useQuery<Group[]>(workspaceId ? groupsPath(workspaceId) : null);

/** Groups in the People dialog: everyone sees who is in which; admins change them. */
export function Groups(props: {
  workspaceId: string;
  members: Member[];
  isAdmin: boolean;
}) {
  const { workspaceId, members, isAdmin } = props;
  const path = groupsPath(workspaceId);
  const { data: groups } = useGroups(workspaceId);
  const [error, setError] = useState<string | null>(null);
  // Membership decides what people see, so the page list is re-read too.
  const changed = () => Promise.all([refresh(path), refreshPages(workspaceId)]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    try {
      await api(path, { body: Object.fromEntries(new FormData(form)) });
      setError(null);
      form.reset();
      await changed();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Could not create it.");
    }
  }

  if (!isAdmin && !groups?.length) return null;
  return (
    <section aria-labelledby="groups-title" className="grid gap-3 border-t pt-5">
      <h3 id="groups-title" className="font-medium">
        Groups
      </h3>
      <p className="text-sm text-muted-foreground">
        Share a page with a group instead of person by person (Share, on the page).
      </p>
      <ul className="grid gap-3">
        {groups?.map((group) => (
          <li key={group.id} className="grid gap-2 rounded-xl border p-3">
            <div className="flex items-center gap-2">
              <span className="flex-1 text-sm font-medium">{group.name}</span>
              {isAdmin && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-danger"
                  onClick={() => {
                    if (
                      confirm(`Delete “${group.name}”? Pages shared with it lose that.`)
                    )
                      void api(`/groups/${group.id}`, { method: "DELETE" }).then(changed);
                  }}
                >
                  Delete<span className="sr-only"> {group.name}</span>
                </Button>
              )}
            </div>
            <ul
              aria-label={`Members of ${group.name}`}
              className="flex flex-wrap gap-x-4 gap-y-1 text-sm"
            >
              {members
                .filter((member) => isAdmin || group.memberIds.includes(member.userId))
                .map((member) => (
                  <li key={member.userId}>
                    <label className="flex items-center gap-1.5">
                      {isAdmin && (
                        <input
                          type="checkbox"
                          checked={group.memberIds.includes(member.userId)}
                          onChange={(event) =>
                            void api(`/groups/${group.id}/members/${member.userId}`, {
                              method: event.target.checked ? "PUT" : "DELETE",
                            }).then(changed)
                          }
                        />
                      )}
                      {member.displayName}
                    </label>
                  </li>
                ))}
            </ul>
          </li>
        ))}
      </ul>
      {isAdmin && (
        <form onSubmit={(event) => void create(event)} className="flex gap-2">
          <Input
            name="name"
            aria-label="New group name"
            placeholder="New group name"
            maxLength={120}
            required
          />
          <Button type="submit" variant="outline">
            Add group
          </Button>
        </form>
      )}
      {error && <FormMessage>{error}</FormMessage>}
    </section>
  );
}

/** Groups in the Share dialog: the level each group has on this page and its sub-pages. */
export function GroupSharing({ page }: { page: PageNode }) {
  const path = `/pages/${page.id}/group-grants`;
  const { data: groups } = useGroups(page.workspaceId);
  const { data: grants } = useQuery<GroupGrant[]>(path);
  if (!groups?.length) return null;
  return (
    <div className="grid gap-1.5">
      <h3 className="text-sm font-medium">Groups</h3>
      <ul className="grid gap-1">
        {groups.map((group) => (
          <li key={group.id} className="flex items-center gap-3 py-1 text-sm">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{group.name}</span>
              <span className="block text-muted-foreground">
                {group.memberIds.length}{" "}
                {group.memberIds.length === 1 ? "person" : "people"}
              </span>
            </span>
            <select
              aria-label={`Access for the group ${group.name}`}
              className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
              value={grants?.find((grant) => grant.groupId === group.id)?.level ?? ""}
              onChange={(event) =>
                void api(`${path}/${group.id}`, {
                  method: event.target.value ? "PUT" : "DELETE",
                  ...(event.target.value && { body: { level: event.target.value } }),
                }).then(() => refresh(path))
              }
            >
              <option value="">Not shared</option>
              {Object.entries(LEVELS).map(([level, label]) => (
                <option key={level} value={level}>
                  {label}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
    </div>
  );
}
