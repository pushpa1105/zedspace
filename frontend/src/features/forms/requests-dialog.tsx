"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { refresh, useQuery } from "@/lib/query";

import type { DatabaseRef } from "./forms-dialog";

interface Request {
  id: string;
  formId: string;
  formTitle: string;
  databaseId: string;
  state: "pending" | "deferred";
  title: string;
  answers: { name: string; value: string }[];
}
type Decision = "accept" | "decline" | "merge" | "defer";

const requestsPath = (pageId: string) => `/pages/${pageId}/requests`;
/** Form answers of a page waiting for a decision; null for people who cannot edit it. */
export const useRequests = (pageId: string, enabled: boolean) =>
  useQuery<Request[]>(enabled ? requestsPath(pageId) : null, { everyMs: 30_000 });

const DONE: Record<Decision, string> = {
  accept: "Accepted",
  decline: "Declined",
  merge: "Merged as a duplicate",
  defer: "Saved for later",
};

/**
 * Triage: one request at a time, decided with 1 (accept), 2 (decline), 3 (duplicate) or
 * H (later). Accepting adds the row to the database, assigned to whoever accepted.
 */
export function RequestsDialog(props: {
  pageId: string;
  databases: () => DatabaseRef[];
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open={props.open} onClose={props.onClose} title="Requests">
      <Requests pageId={props.pageId} databases={props.databases()} />
    </Dialog>
  );
}

function Requests({ pageId, databases }: { pageId: string; databases: DatabaseRef[] }) {
  const { data: requests } = useRequests(pageId, true);
  const [last, setLast] = useState<{ request: Request; decision: Decision } | null>(null);
  const [error, setError] = useState("");
  const duplicate = useRef<HTMLSelectElement>(null);
  const request = requests?.[0];
  const rows = databases.find((item) => item.id === request?.databaseId)?.rows ?? [];

  async function send(target: Request, decision: Decision | "undo", rowId?: string) {
    setError("");
    try {
      await api(`/forms/${target.formId}/requests/${target.id}`, {
        body: { decision, rowId },
      });
      setLast(decision === "undo" ? null : { request: target, decision });
    } catch {
      setError("That did not work. Try again.");
    }
    await refresh(requestsPath(pageId));
  }

  // The shortcuts work wherever focus is in the dialog (it is modal while this is mounted).
  const shortcut = useEffectEvent((key: string) => {
    if (!request) return;
    if (key === "1") void send(request, "accept");
    else if (key === "2") void send(request, "decline");
    else if (key === "3") duplicate.current?.focus();
    else if (key === "h") void send(request, "defer");
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLSelectElement || event.repeat) return;
      shortcut(event.key.toLowerCase());
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="grid gap-4">
      {request ? (
        <>
          <div className="grid gap-1">
            <p className="text-xs text-muted-foreground">
              {request.formTitle} · {requests.length} waiting
              {request.state === "deferred" && " · saved for later"}
            </p>
            <h3 className="text-base font-semibold">{request.title}</h3>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              {request.answers.map((answer) => (
                <div key={answer.name} className="contents">
                  <dt className="text-muted-foreground">{answer.name}</dt>
                  <dd>{answer.value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void send(request, "accept")}>
              Accept <kbd className="text-xs opacity-70">1</kbd>
            </Button>
            <Button variant="outline" onClick={() => void send(request, "decline")}>
              Decline <kbd className="text-xs opacity-70">2</kbd>
            </Button>
            <Button variant="outline" onClick={() => void send(request, "defer")}>
              Later <kbd className="text-xs opacity-70">H</kbd>
            </Button>
          </div>
          {rows.length > 0 && (
            <select
              ref={duplicate}
              aria-label="Duplicate of (3)"
              className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
              value=""
              onChange={(event) => void send(request, "merge", event.target.value)}
            >
              <option value="">Duplicate of… (3)</option>
              {rows.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.title || "Untitled"}
                </option>
              ))}
            </select>
          )}
        </>
      ) : (
        requests && <p className="text-sm text-muted-foreground">Nothing is waiting.</p>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
      {last && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          {DONE[last.decision]}: {last.request.title}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void send(last.request, "undo")}
          >
            Undo
          </Button>
        </p>
      )}
    </div>
  );
}
