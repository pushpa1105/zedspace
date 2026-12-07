"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { refresh, useQuery } from "@/lib/query";
import { cn } from "@/lib/utils";

interface Version {
  id: string;
  createdAt: string;
  author: string | null;
}

/**
 * The page's history: pick a version to read it, restore it if it is the one you want.
 * Restoring is an edit like any other, so people on the page see it happen, and the
 * text from before the restore is kept as a version of its own.
 */
export function HistoryDialog(props: {
  pageId: string;
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={props.open}
      onClose={props.onClose}
      title="Page history"
      className="max-w-3xl"
    >
      <History pageId={props.pageId} onClose={props.onClose} />
    </Dialog>
  );
}

function History({ pageId, onClose }: { pageId: string; onClose: () => void }) {
  const path = `/pages/${pageId}/versions`;
  const { data: versions } = useQuery<Version[]>(path);
  const [picked, setPicked] = useState<string | null>(null);
  const selected = picked ?? versions?.[0]?.id ?? null;
  const { data: preview } = useQuery<{ text: string }>(
    selected ? `${path}/${selected}` : null,
  );

  if (versions?.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No versions yet. One is kept when people leave the page, at most every 10 minutes,
        for 30 days.
      </p>
    );
  }
  return (
    <div className="grid gap-4 sm:grid-cols-[14rem_minmax(0,1fr)]">
      <ul
        aria-label="Versions"
        className="grid max-h-96 content-start gap-1 overflow-y-auto"
      >
        {versions?.map((version) => (
          <li key={version.id}>
            <button
              type="button"
              aria-current={version.id === selected}
              className={cn(
                "w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-hover",
                version.id === selected && "bg-selected text-selected-foreground",
              )}
              onClick={() => setPicked(version.id)}
            >
              <span className="block font-medium">
                {new Date(version.createdAt).toLocaleString()}
              </span>
              <span className="block text-xs text-muted-foreground">
                {version.author ?? "Someone who has left"}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="grid content-start gap-3">
        <pre
          aria-label="Version text"
          className="max-h-80 overflow-y-auto rounded-xl border bg-surface-sunken p-4 font-sans text-sm whitespace-pre-wrap"
        >
          {preview ? preview.text || "(empty page)" : "…"}
        </pre>
        <Button
          className="justify-self-start"
          disabled={!selected}
          onClick={() =>
            void api(`${path}/${selected}/restore`, { method: "POST" })
              .then(() => refresh(path))
              .then(onClose)
          }
        >
          Restore this version
        </Button>
        <p className="text-xs text-muted-foreground">
          The preview is the text only. Restoring brings back the whole page as it was,
          and keeps what is there now as a version you can return to.
        </p>
      </div>
    </div>
  );
}
