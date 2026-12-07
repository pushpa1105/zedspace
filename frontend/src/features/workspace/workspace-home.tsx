"use client";

import { useParams, useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";

import { AuthShell } from "@/components/layout/brand";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { routes } from "@/config/routes";
import { useSession } from "@/features/auth";
import { api, ApiError } from "@/lib/api";
import { refresh } from "@/lib/query";

import { useWorkspaces, type Workspace } from "./data";

/** `/w`: opens the last used workspace, or onboards a user who has none. */
export function WorkspaceHome() {
  const router = useRouter();
  const { data: workspaces } = useWorkspaces();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!workspaces?.length) return;
    const last = localStorage.getItem("zed.workspace");
    const target = workspaces.find((item) => item.id === last) ?? workspaces[0];
    if (target) router.replace(routes.workspace(target.id));
  }, [workspaces, router]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const body = Object.fromEntries(new FormData(event.currentTarget));
      const workspace = await api<Workspace>("/workspaces", { body });
      await refresh("/workspaces");
      router.replace(routes.workspace(workspace.id));
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Could not create it.");
    }
  }

  if (!workspaces || workspaces.length > 0) return null;
  return (
    <AuthShell>
      <form onSubmit={create} className="grid gap-4">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold">Create your workspace</h1>
          <p className="text-sm text-muted-foreground">
            A workspace holds your team&apos;s pages. You can invite people next.
          </p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="workspace-name">Workspace name</Label>
          <Input
            id="workspace-name"
            name="name"
            placeholder="Acme"
            maxLength={120}
            required
          />
        </div>
        {error && <FormMessage>{error}</FormMessage>}
        <Button type="submit" size="lg">
          Create workspace
        </Button>
      </form>
    </AuthShell>
  );
}

interface InvitePreview {
  workspaceName: string;
  email: string;
  role: string;
}

/** `/invite/[token]`: shows what the invitation grants, then joins with the signed-in account. */
export function AcceptInvite() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const { user, signOut } = useSession();
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<InvitePreview>(`/invites/${token}`).then(setInvite, (failure: ApiError) =>
      setError(failure.message),
    );
  }, [token]);

  async function accept() {
    try {
      const workspace = await api<Workspace>(`/invites/${token}/accept`, {
        method: "POST",
      });
      await refresh("/workspaces");
      router.replace(routes.workspace(workspace.id));
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Could not join.");
    }
  }

  const next = `?next=${encodeURIComponent(routes.invite(token))}`;
  const wrongAccount = user && invite && user.email !== invite.email;
  return (
    <AuthShell>
      <div className="grid gap-4">
        {invite ? (
          <>
            <h1 className="text-2xl font-semibold">Join {invite.workspaceName}</h1>
            <p className="text-sm text-muted-foreground">
              You were invited as <strong>{invite.email}</strong> with the {invite.role}{" "}
              role.
            </p>
          </>
        ) : (
          !error && (
            <p className="text-sm text-muted-foreground">Checking the invitation…</p>
          )
        )}
        {error && <FormMessage>{error}</FormMessage>}
        {invite && user === null && (
          <div className="flex gap-2">
            <Button onClick={() => router.push(`${routes.register}${next}` as never)}>
              Create account
            </Button>
            <Button
              variant="outline"
              onClick={() => router.push(`${routes.login}${next}` as never)}
            >
              Sign in
            </Button>
          </div>
        )}
        {wrongAccount && (
          <>
            <FormMessage>
              You are signed in as {user.email}. Sign in as {invite.email} to accept.
            </FormMessage>
            <Button variant="outline" onClick={() => void signOut()}>
              Sign out
            </Button>
          </>
        )}
        {invite && user && !wrongAccount && (
          <Button size="lg" onClick={() => void accept()}>
            Join workspace
          </Button>
        )}
      </div>
    </AuthShell>
  );
}
