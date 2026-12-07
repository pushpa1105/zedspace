"use client";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

import { deletePage, type PageNode, pageTitle, restorePage, useTrash } from "./data";

/** Pages the user moved to the trash (or may restore), each with its sub-pages. */
export function TrashDialog({
  workspaceId,
  open,
  onClose,
}: {
  workspaceId: string;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onClose={onClose} title="Trash">
      <Trash workspaceId={workspaceId} />
    </Dialog>
  );
}

function Trash({ workspaceId }: { workspaceId: string }) {
  const { data: pages } = useTrash(workspaceId);
  if (!pages) return null;
  if (pages.length === 0) {
    return <p className="text-sm text-muted-foreground">The trash is empty.</p>;
  }
  const remove = (page: PageNode) => {
    const sure = confirm(
      `Delete "${pageTitle(page)}" and its sub-pages for good? This cannot be undone.`,
    );
    if (sure) void deletePage(page);
  };
  return (
    <ul className="grid max-h-80 gap-1 overflow-y-auto">
      {pages.map((page) => (
        <li key={page.id} className="flex items-center gap-2 py-1 text-sm">
          <span className="min-w-0 flex-1 truncate">{pageTitle(page)}</span>
          <Button variant="outline" size="sm" onClick={() => void restorePage(page)}>
            Restore
            <span className="sr-only"> {pageTitle(page)}</span>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-danger"
            onClick={() => remove(page)}
          >
            Delete forever
            <span className="sr-only"> {pageTitle(page)}</span>
          </Button>
        </li>
      ))}
    </ul>
  );
}
