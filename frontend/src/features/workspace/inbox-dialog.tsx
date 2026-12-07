"use client";

import type { Route } from "next";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { routes } from "@/config/routes";
import { cn } from "@/lib/utils";

import { markRead, type Notice, useInbox } from "./data";

const WHAT: Record<Notice["kind"], (notice: Notice) => string> = {
  assigned: (notice) => `${notice.actorName ?? "Someone"} assigned you`,
  form: () => "New answer to your form",
  accepted: (notice) => `${notice.actorName ?? "Someone"} accepted your request`,
  declined: (notice) => `${notice.actorName ?? "Someone"} declined your request`,
  merged: () => "Your request was already on the list",
  automation: () => "Automation",
};
const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

/** What happened that concerns me: assignments and form answers, newest first. */
export function InboxDialog(props: {
  workspaceId: string;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { data: notices } = useInbox(props.workspaceId);

  const openNotice = (notice: Notice) => {
    void markRead(props.workspaceId, notice.id);
    if (!notice.pageId) return;
    props.onClose();
    const page = routes.page(props.workspaceId, notice.pageId);
    router.push((notice.rowId ? `${page}#row-${notice.rowId}` : page) as Route);
  };

  return (
    <Dialog open={props.open} onClose={props.onClose} title="Inbox">
      {notices?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Nothing yet. You will hear here when a task is assigned to you or someone
          answers one of your forms.
        </p>
      )}
      <ul aria-label="Notifications" className="grid max-h-96 gap-1 overflow-y-auto">
        {notices?.map((notice) => (
          <li key={notice.id}>
            <button
              type="button"
              className="grid w-full gap-0.5 rounded-md px-3 py-2 text-left text-sm hover:bg-hover"
              onClick={() => openNotice(notice)}
            >
              <span className={cn("truncate", !notice.readAt && "font-semibold")}>
                {!notice.readAt && <span className="sr-only">Unread: </span>}
                {WHAT[notice.kind](notice)}: {notice.title || "Untitled"}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {notice.pageId ? `${notice.pageTitle || "Untitled"} · ` : ""}
                {when(notice.createdAt)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {notices?.some((notice) => !notice.readAt) && (
        <Button
          variant="outline"
          size="sm"
          className="justify-self-start"
          onClick={() => void markRead(props.workspaceId)}
        >
          Mark all as read
        </Button>
      )}
    </Dialog>
  );
}
