"use client";

import { useRouter } from "next/navigation";
import { type KeyboardEvent, useEffect, useState } from "react";

import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { routes } from "@/config/routes";
import { cn } from "@/lib/utils";

import { pageTitle, type SearchHit, searchPages, useMembers } from "./data";

/** Renders "…the ⟦rocket⟧ launch…" with the hits emphasised (as text, never as HTML). */
function Snippet({ text }: { text: string }) {
  return text.split(/⟦(.*?)⟧/).map((part, index) =>
    index % 2 ? (
      <mark key={index} className="rounded-sm bg-selected text-foreground">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

/** Something the palette can do besides opening a page. */
export interface Command {
  label: string;
  run: () => void;
}

/**
 * The palette: search across the pages the user may see, and run a command. Pages come
 * first, then the commands whose name contains what was typed. Arrow keys move, Enter opens.
 */
export function SearchDialog({
  workspaceId,
  commands,
  open,
  onClose,
}: {
  workspaceId: string;
  commands: Command[];
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<{ query: string; hits: SearchHit[] } | null>(null);
  const [active, setActive] = useState(0);
  const [titleOnly, setTitleOnly] = useState(false);
  const [createdBy, setCreatedBy] = useState("");
  // Guests may not list members: they simply get no "Created by" filter.
  const { data: members } = useMembers(open ? workspaceId : null);
  const term = query.trim();
  // Results are shown only for the exact question they answer, so Enter never opens a
  // page that matched an earlier query.
  const asked = JSON.stringify([term, titleOnly, createdBy]);

  // Debounced; a slow answer for an older query is ignored.
  useEffect(() => {
    if (!term) return;
    let stale = false;
    const timer = setTimeout(() => {
      void searchPages(workspaceId, term, { titleOnly, createdBy }).then((hits) => {
        if (stale) return;
        setResult({ query: asked, hits });
        setActive(0);
      });
    }, 150);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [term, asked, workspaceId, titleOnly, createdBy]);

  const answered = term !== "" && result?.query === asked;
  const hits = answered ? result.hits : [];
  const matching = commands.filter((command) =>
    command.label.toLowerCase().includes(term.toLowerCase()),
  );
  const optionId = (index: number) =>
    index < hits.length ? `search-hit-${hits[index]?.id}` : `search-command-${index}`;
  const close = () => {
    setQuery("");
    setResult(null);
    onClose();
  };
  const choose = (index: number) => {
    const hit = hits[index];
    const command = matching[index - hits.length];
    if (!hit && !command) return;
    close();
    if (hit) router.push(routes.page(workspaceId, hit.id));
    else command?.run();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown")
      setActive((index) => Math.min(index + 1, hits.length + matching.length - 1));
    else if (event.key === "ArrowUp") setActive((index) => Math.max(index - 1, 0));
    else if (event.key === "Enter") choose(active);
    else return;
    event.preventDefault();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Search pages"
      hideTitle
      className="mt-[12vh]"
    >
      <Input
        autoFocus
        role="combobox"
        aria-label="Search pages"
        aria-expanded={hits.length + matching.length > 0}
        aria-controls="search-results"
        aria-activedescendant={
          active < hits.length + matching.length ? optionId(active) : undefined
        }
        placeholder="Search pages or type a command…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={titleOnly}
            onChange={(event) => setTitleOnly(event.target.checked)}
          />
          Titles only
        </label>
        {members && (
          <label className="flex items-center gap-2">
            Created by
            <select
              className="h-8 rounded-md border border-input bg-transparent px-2"
              value={createdBy}
              onChange={(event) => setCreatedBy(event.target.value)}
            >
              <option value="">Anyone</option>
              {members.map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.displayName}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <ul id="search-results" role="listbox" aria-label="Results" className="grid gap-1">
        {hits.map((hit, index) => (
          <li
            key={hit.id}
            id={optionId(index)}
            role="option"
            aria-selected={index === active}
            className={cn(
              "cursor-pointer rounded-md px-3 py-2",
              index === active && "bg-selected",
            )}
            onMouseEnter={() => setActive(index)}
            onClick={() => choose(index)}
          >
            <p className="truncate text-sm font-medium">{pageTitle(hit)}</p>
            {hit.path.length > 0 && (
              <p className="truncate text-xs text-muted-foreground">
                in {hit.path.map((title) => title || "Untitled").join(" / ")}
              </p>
            )}
            {hit.snippet && (
              <p className="line-clamp-2 text-xs text-muted-foreground">
                <Snippet text={hit.snippet} />
              </p>
            )}
          </li>
        ))}
      </ul>
      <ul role="listbox" aria-label="Commands" className="grid gap-1">
        {matching.map((command, at) => {
          const index = hits.length + at;
          return (
            <li
              key={command.label}
              id={optionId(index)}
              role="option"
              aria-selected={index === active}
              className={cn(
                "cursor-pointer rounded-md px-3 py-1.5 text-sm",
                index === active && "bg-selected",
              )}
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(index)}
            >
              {command.label}
            </li>
          );
        })}
      </ul>
      <p role="status" className="text-xs text-muted-foreground">
        {!term
          ? "Type to search titles and text, or pick a command. ↑ ↓ to move, Enter to open."
          : !answered
            ? "Searching…"
            : hits.length === 0
              ? "No pages match."
              : `${hits.length} result${hits.length === 1 ? "" : "s"}`}
      </p>
    </Dialog>
  );
}
