"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { AddIcon, PrivateIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { routes } from "@/config/routes";
import { api, ApiError } from "@/lib/api";
import { refresh, useQuery } from "@/lib/query";

import { refreshPages } from "./data";

interface Teamspace {
  pageId: string;
  name: string;
  access: keyof typeof ACCESS;
  member: boolean;
  memberCount: number;
}
const ACCESS = {
  open: "Open: everyone in the workspace sees it and can join",
  closed: "Closed: everyone sees it exists, an admin adds people",
  private: "Private: only its members know it exists",
};

/**
 * The teamspaces a person may know about. One they can open is a link to its home page;
 * a closed one they are not in is only named. Members are managed as the group of the
 * same name in People.
 */
export function Teamspaces(props: { workspaceId: string; canCreate: boolean }) {
  const { workspaceId, canCreate } = props;
  const path = `/workspaces/${workspaceId}/teamspaces`;
  const router = useRouter();
  const { data: spaces } = useQuery<Teamspace[]>(path);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = () => Promise.all([refresh(path), refreshPages(workspaceId)]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const body = Object.fromEntries(new FormData(event.currentTarget));
      const { pageId } = await api<{ pageId: string }>(path, { body });
      await changed();
      setCreating(false);
      setError(null);
      router.push(routes.page(workspaceId, pageId));
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Could not create it.");
    }
  }

  if (!canCreate) return null; // guests have no teamspaces
  return (
    <section aria-labelledby="nav-teamspaces" className="px-3 pt-4">
      <div className="flex items-center justify-between px-2.5 pb-1.5">
        <h2
          id="nav-teamspaces"
          className="text-[0.6875rem] font-semibold tracking-wider text-muted-foreground uppercase"
        >
          Teamspaces
        </h2>
        <button
          type="button"
          aria-label="New teamspace"
          className="grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-hover hover:text-foreground"
          onClick={() => setCreating(true)}
        >
          <AddIcon className="size-4" />
        </button>
      </div>
      <ul className="grid gap-px">
        {spaces?.map((space) => {
          const reachable = space.member || space.access === "open";
          return (
            <li
              key={space.pageId}
              className="group flex h-8 items-center gap-1 rounded-lg px-2.5 text-sm hover:bg-hover"
            >
              {reachable ? (
                <Link
                  href={routes.page(workspaceId, space.pageId)}
                  className="min-w-0 flex-1 truncate"
                >
                  {space.name || "Untitled"}
                </Link>
              ) : (
                <span
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-muted-foreground"
                  title="Closed: an admin can add you"
                >
                  <span className="truncate">{space.name || "Untitled"}</span>
                  <PrivateIcon className="size-3 shrink-0" aria-label="Closed" />
                </span>
              )}
              {(space.member || space.access === "open") && (
                <button
                  type="button"
                  className="rounded-md px-1.5 text-xs text-muted-foreground hover:text-foreground pointer-fine:opacity-0 pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:opacity-100"
                  onClick={() =>
                    void api(`${path}/${space.pageId}/membership`, {
                      method: space.member ? "DELETE" : "PUT",
                    }).then(changed)
                  }
                >
                  {space.member ? "Leave" : "Join"}
                  <span className="sr-only"> {space.name}</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <Dialog open={creating} onClose={() => setCreating(false)} title="New teamspace">
        <form onSubmit={(event) => void create(event)} className="grid gap-3">
          <Input
            name="name"
            aria-label="Teamspace name"
            placeholder="Name"
            maxLength={120}
            required
          />
          <select
            name="access"
            aria-label="Who can see it"
            className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
          >
            {Object.entries(ACCESS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">
            A teamspace is a home page with its own members. You manage the members as the
            group of the same name, in People.
          </p>
          {error && <FormMessage>{error}</FormMessage>}
          <Button type="submit" className="justify-self-start">
            Create teamspace
          </Button>
        </form>
      </Dialog>
    </section>
  );
}
