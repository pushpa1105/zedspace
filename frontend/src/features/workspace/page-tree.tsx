"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import {
  AddIcon,
  CollapsedIcon,
  CopyIcon,
  DeleteIcon,
  PageIcon,
  PrivateIcon,
} from "@/components/icons";
import { routes } from "@/config/routes";
import { cn } from "@/lib/utils";

import {
  canEdit,
  createPage,
  duplicatePage,
  type PageNode,
  pageTitle,
  trashPage,
  updatePage,
} from "./data";

const rowAction =
  "grid size-6 shrink-0 place-items-center rounded-sm text-muted-foreground hover:bg-border hover:text-foreground [&_svg]:size-3.5";

/** The nested page list. Pages whose parent is not visible to the user appear at the top level. */
export function PageTree({
  pages,
  workspaceId,
}: {
  pages: PageNode[];
  workspaceId: string;
}) {
  const router = useRouter();
  const activeId = useParams<{ pageId?: string }>().pageId;
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [dragged, setDragged] = useState<PageNode | null>(null);
  const [over, setOver] = useState<string | null>(null);

  /** A page can go into any page I may edit, except itself and its own sub-pages. */
  const accepts = (target: PageNode) => {
    if (!dragged || !canEdit(target.access)) return false;
    for (let node: PageNode | undefined = target; node;) {
      if (node.id === dragged.id) return false;
      const parentId: string | null = node.parentId;
      node = pages.find((page) => page.id === parentId);
    }
    return target.id !== dragged.parentId;
  };
  const drop = (parentId: string | null) => {
    if (dragged) void updatePage(dragged, { parentId });
    setDragged(null);
    setOver(null);
  };

  const childrenOf = useMemo(() => {
    const ids = new Set(pages.map((page) => page.id));
    const map = new Map<string | null, PageNode[]>();
    for (const page of pages) {
      const key = page.parentId && ids.has(page.parentId) ? page.parentId : null;
      map.set(key, [...(map.get(key) ?? []), page]);
    }
    return map;
  }, [pages]);

  const toggle = (id: string) =>
    setClosed((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  async function add(parentId: string | null) {
    const page = await createPage(workspaceId, parentId);
    router.push(routes.page(workspaceId, page.id));
  }

  async function remove(page: PageNode) {
    if (!confirm(`Move "${pageTitle(page)}" and its sub-pages to the trash?`)) return;
    await trashPage(page);
    if (page.id === activeId) router.push(routes.workspace(workspaceId));
  }

  const renderLevel = (parentId: string | null, depth: number) => (
    <ul role={depth === 0 ? "tree" : "group"} className="grid gap-px">
      {(childrenOf.get(parentId) ?? []).map((page) => {
        const hasChildren = childrenOf.has(page.id);
        const isOpen = hasChildren && !closed.has(page.id);
        return (
          <li
            key={page.id}
            role="treeitem"
            aria-selected={page.id === activeId}
            aria-expanded={hasChildren ? isOpen : undefined}
          >
            <div
              className={cn(
                "group flex h-8 items-center gap-1 rounded-lg pr-1 text-sm hover:bg-hover",
                page.id === activeId &&
                  "bg-surface-raised font-medium text-selected-foreground shadow-raised hover:bg-surface-raised",
                over === page.id && "ring-2 ring-ring ring-inset",
              )}
              style={{ paddingLeft: depth * 12 + 4 }}
              draggable={page.access === "full"}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                setDragged(page);
              }}
              onDragEnd={() => drop(dragged?.parentId ?? null)}
              onDragOver={(event) => {
                if (!accepts(page)) return;
                event.preventDefault();
                setOver(page.id);
              }}
              onDragLeave={() => setOver(null)}
              onDrop={(event) => {
                event.preventDefault();
                if (accepts(page)) drop(page.id);
              }}
            >
              <button
                type="button"
                className={cn(rowAction, !hasChildren && "invisible")}
                aria-label={isOpen ? "Collapse" : "Expand"}
                onClick={() => toggle(page.id)}
              >
                <CollapsedIcon
                  className={cn("transition-transform", isOpen && "rotate-90")}
                />
              </button>
              <Link
                href={routes.page(workspaceId, page.id)}
                draggable={false}
                className="flex min-w-0 flex-1 items-center gap-1.5 self-stretch"
              >
                <span
                  className="shrink-0 text-muted-foreground [&_svg]:size-4"
                  aria-hidden
                >
                  {page.icon ?? <PageIcon />}
                </span>
                <span className="truncate">{pageTitle(page)}</span>
                {page.visibility === "private" && (
                  <PrivateIcon
                    className="size-3 shrink-0 text-muted-foreground"
                    aria-label="Private"
                  />
                )}
              </Link>
              {/* Always visible on touch screens, on hover/focus with a pointer. */}
              <span className="flex pointer-fine:opacity-0 pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:opacity-100">
                {page.access === "full" && (
                  <button
                    type="button"
                    className={rowAction}
                    aria-label={`Move ${pageTitle(page)} to trash`}
                    onClick={() => void remove(page)}
                  >
                    <DeleteIcon />
                  </button>
                )}
                {canEdit(page.access) && (
                  <button
                    type="button"
                    className={rowAction}
                    aria-label={`Duplicate ${pageTitle(page)}`}
                    onClick={() =>
                      void duplicatePage(page).then((id) =>
                        router.push(routes.page(workspaceId, id)),
                      )
                    }
                  >
                    <CopyIcon />
                  </button>
                )}
                {canEdit(page.access) && (
                  <button
                    type="button"
                    className={rowAction}
                    aria-label={`Add a page inside ${pageTitle(page)}`}
                    onClick={() => void add(page.id)}
                  >
                    <AddIcon />
                  </button>
                )}
              </span>
            </div>
            {isOpen && renderLevel(page.id, depth + 1)}
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      {renderLevel(null, 0)}
      {dragged?.parentId && (
        <div
          className={cn(
            "mt-1 rounded-md border border-dashed px-2 py-1.5 text-xs text-muted-foreground",
            over === "top" && "border-ring text-foreground",
          )}
          onDragOver={(event) => {
            event.preventDefault();
            setOver("top");
          }}
          onDragLeave={() => setOver(null)}
          onDrop={(event) => {
            event.preventDefault();
            drop(null);
          }}
        >
          Drop here to move to the top level
        </div>
      )}
    </>
  );
}
