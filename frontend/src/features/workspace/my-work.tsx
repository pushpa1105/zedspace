"use client";

import type { Route } from "next";
import Link from "next/link";
import { useParams } from "next/navigation";

import { routes } from "@/config/routes";
import { cn } from "@/lib/utils";

import { type AssignedRow, useMyWork } from "./data";

const day = (iso: string) =>
  new Date(`${iso}T00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });

/** Database rows as links that open the row on its page. */
export function WorkList({
  workspaceId,
  rows,
}: {
  workspaceId: string;
  rows: AssignedRow[];
}) {
  const today = new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local
  return (
    <ul aria-label="Assigned to me" className="divide-y">
      {rows.map((row) => (
        <li key={row.pageId + row.rowId}>
          <Link
            href={`${routes.page(workspaceId, row.pageId)}#row-${row.rowId}` as Route}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-2.5 hover:bg-hover"
          >
            <span className="min-w-0 flex-1 basis-48">
              <span className="block truncate font-medium">
                {row.title || "Untitled"}
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {row.databaseTitle || "Database"} · {row.pageTitle || "Untitled"}
              </span>
            </span>
            {row.status && (
              <span className="rounded-full border px-2 py-0.5 text-xs">
                {row.status}
              </span>
            )}
            {row.due && (
              <time
                dateTime={row.due}
                className={cn(
                  "text-xs text-muted-foreground",
                  row.due < today && "font-medium text-danger",
                )}
              >
                {row.due < today ? "Overdue · " : "Due "}
                {day(row.due)}
              </time>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Everything assigned to me across the workspace, soonest due first. */
export function MyWork() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const { data: rows } = useMyWork(workspaceId);

  return (
    <>
      <header className="flex h-14 shrink-0 items-center border-b pr-3 pl-14 md:pl-4">
        <h1 className="text-sm font-medium">My work</h1>
      </header>
      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-(--doc-width) px-5 py-8 md:px-10">
          {rows?.length === 0 && (
            <p className="text-muted-foreground">
              Nothing is assigned to you. Rows show up here when someone picks you in an
              “Assignee” column of a database.
            </p>
          )}
          {rows && <WorkList workspaceId={workspaceId} rows={rows} />}
        </div>
      </main>
    </>
  );
}
