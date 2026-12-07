"use client";

import { type FormEvent, type RefObject, useState } from "react";

import { CheckIcon, CloseIcon, CopyIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { routes } from "@/config/routes";
import { api, ApiError } from "@/lib/api";
import { refresh } from "@/lib/query";

import { useMembers, type Workspace } from "./data";
import { Groups } from "./groups";

const ROLE_HELP = {
  member: "Can see and edit every shared page",
  admin: "Member, plus manages people and settings",
  guest: "Sees only the pages shared with them",
} as const;

/** People in the workspace, and invitations. Opened with `ref.current.showModal()`. */
export function MembersDialog({
  workspace,
  currentUserId,
  ref,
}: {
  workspace: Workspace;
  currentUserId: string;
  ref: RefObject<HTMLDialogElement | null>;
}) {
  const isAdmin = workspace.role === "admin" || workspace.role === "owner";
  const membersPath = `/workspaces/${workspace.id}/members`;
  const { data: members } = useMembers(workspace.role === "guest" ? null : workspace.id);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setError(null);
    try {
      const { token } = await api<{ token: string }>(
        `/workspaces/${workspace.id}/invites`,
        {
          body: Object.fromEntries(new FormData(form)),
        },
      );
      setLink(location.origin + routes.invite(token));
      setCopied(false);
      form.reset();
    } catch (failure) {
      setError(
        failure instanceof ApiError ? failure.message : "Could not create the invite.",
      );
    }
  }

  async function remove(userId: string, name: string) {
    if (
      !confirm(
        `Remove ${name} from ${workspace.name}? Their open pages close immediately.`,
      )
    ) {
      return;
    }
    await api(`${membersPath}/${userId}`, { method: "DELETE" });
    await refresh(membersPath);
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="members-title"
      className="m-auto w-full max-w-lg rounded-xl border bg-surface-raised p-0 text-foreground shadow-overlay"
    >
      <div className="grid gap-5 p-6">
        <header className="flex items-center justify-between">
          <h2 id="members-title" className="text-lg font-semibold">
            People in {workspace.name}
          </h2>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close"
            onClick={() => ref.current?.close()}
          >
            <CloseIcon />
          </Button>
        </header>

        <ul className="grid max-h-60 gap-1 overflow-y-auto">
          {members?.map((member) => (
            <li key={member.userId} className="flex items-center gap-3 py-1 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{member.displayName}</span>
                <span className="block truncate text-muted-foreground">
                  {member.email}
                </span>
              </span>
              <span className="text-muted-foreground capitalize">{member.role}</span>
              {isAdmin && member.role !== "owner" && member.userId !== currentUserId && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void remove(member.userId, member.displayName)}
                >
                  Remove
                </Button>
              )}
            </li>
          ))}
        </ul>

        {members && (
          <Groups workspaceId={workspace.id} members={members} isAdmin={isAdmin} />
        )}

        {isAdmin && (
          <form onSubmit={invite} className="grid gap-3 border-t pt-5">
            <h3 className="font-medium">Invite someone</h3>
            <div className="flex flex-wrap gap-2">
              <div className="grid min-w-48 flex-1 gap-1.5">
                <Label htmlFor="invite-email">Email</Label>
                <Input id="invite-email" name="email" type="email" required />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="invite-role">Role</Label>
                <select
                  id="invite-role"
                  name="role"
                  className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
                >
                  {Object.entries(ROLE_HELP).map(([role, help]) => (
                    <option key={role} value={role} title={help}>
                      {role[0]?.toUpperCase() + role.slice(1)} — {help}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {error && <FormMessage>{error}</FormMessage>}
            <Button type="submit" className="justify-self-start">
              Create invite link
            </Button>
            {link && (
              <div className="grid gap-1.5" role="status">
                <Label htmlFor="invite-link">
                  Send this link to them. It works once, for 7 days, only for that email.
                </Label>
                <div className="flex gap-2">
                  <Input id="invite-link" readOnly value={link} />
                  <Button
                    variant="outline"
                    onClick={() =>
                      void navigator.clipboard.writeText(link).then(() => setCopied(true))
                    }
                  >
                    {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
                    {copied ? "Copied" : "Copy"}
                  </Button>
                </div>
              </div>
            )}
          </form>
        )}
      </div>
    </dialog>
  );
}
