"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  AutomationIcon,
  CommentIcon,
  FavoriteIcon,
  FormIcon,
  HistoryIcon,
  OfflineIcon,
  PdfIcon,
  ShareIcon,
} from "@/components/icons";
import { Button } from "@/components/ui/button";
import { routes } from "@/config/routes";
import { useUser } from "@/features/auth";
import { AutomationsDialog, PageButtons } from "@/features/automations";
import { FormsDialog, RequestsDialog, useRequests } from "@/features/forms";
import {
  canEdit,
  type PageNode,
  pageTitle,
  setFavorite,
  ShareDialog,
  updatePage,
  useMembers,
  usePages,
} from "@/features/workspace";
import { refresh } from "@/lib/query";
import { useQuery } from "@/lib/query";
import { cn } from "@/lib/utils";

import {
  CollabEditor,
  type Collaborator,
  type EditorHandle,
  type SyncStatus,
} from "./collab-editor";
import { HistoryDialog } from "./history-dialog";
import { TEMPLATES } from "./templates";

/** Text + tone for each state; the icon/wording carries the meaning, colour only supports it. */
const STATUS: Record<SyncStatus, { label: string; tone: string; hint: string }> = {
  connecting: {
    label: "Connecting…",
    tone: "text-muted-foreground",
    hint: "Opening the page",
  },
  saving: {
    label: "Saving…",
    tone: "text-muted-foreground",
    hint: "Waiting for the server to confirm it stored your last change",
  },
  synced: {
    label: "Saved",
    tone: "text-success",
    hint: "The server has stored every change you made",
  },
  reconnecting: {
    label: "Reconnecting…",
    tone: "text-warning",
    hint: "Changes are kept in this tab and sent when the connection returns",
  },
  offline: {
    label: "Offline",
    tone: "text-warning",
    hint: "Changes are kept in this tab and sent when you are back online. Don't close it.",
  },
  revoked: {
    label: "Access removed",
    tone: "text-danger",
    hint: "You can no longer open this page. Unsent changes were not saved.",
  },
};

export function PageView() {
  const { workspaceId, pageId } = useParams<{ workspaceId: string; pageId: string }>();
  const router = useRouter();
  const user = useUser();
  const { data: pages } = usePages(workspaceId);
  const page = pages?.find((item) => item.id === pageId);
  const article = useRef<HTMLElement>(null);
  const commentsHost = useRef<HTMLDivElement>(null);
  const handle = useRef<EditorHandle | null>(null);
  const [empty, setEmpty] = useState(false);
  // Guests may not list members (the request fails): they see assignees as “Someone”.
  const members = useMembers(workspaceId);
  const roster = useMemo(
    () =>
      members.data?.map((member) => ({ id: member.userId, name: member.displayName })) ??
      [],
    [members.data],
  );
  const [commentHint, setCommentHint] = useState(false);
  const [status, setStatus] = useState<SyncStatus>("connecting");
  const [people, setPeople] = useState<Collaborator[]>([]);
  const [showComments, setShowComments] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [forms, setForms] = useState(false);
  const [triage, setTriage] = useState(false);
  const [automations, setAutomations] = useState(false);
  const [history, setHistory] = useState(false);
  const waiting = useRequests(pageId, !!page && canEdit(page.access)).data?.length ?? 0;

  // The page list is the source of truth for "may I see this page".
  useEffect(() => {
    if (pages && !page) router.replace(routes.workspace(workspaceId));
  }, [pages, page, router, workspaceId]);

  if (!page || members.isLoading) return null;
  const editable = canEdit(page.access);
  const trail: PageNode[] = [];
  for (let node: PageNode | undefined = page; node;) {
    trail.unshift(node);
    const parentId: string | null = node.parentId;
    node = pages?.find((item) => item.id === parentId);
  }

  async function exportPdf() {
    if (!article.current) return;
    const { pdf } = await import("zedpdf"); // loaded only when someone exports
    await pdf(article.current, {
      format: "A4",
      margin: "16mm",
      title: pageTitle(page),
      filename: pageTitle(page),
    }).download();
  }

  const state = STATUS[status];
  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b pr-3 pl-14 md:pl-4">
        <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
          <ol className="flex items-center gap-1 text-sm text-muted-foreground">
            {trail.map((node, index) => (
              <li key={node.id} className="flex min-w-0 items-center gap-1">
                {index > 0 && <span aria-hidden>/</span>}
                {node.id === page.id ? (
                  <span aria-current="page" className="truncate text-foreground">
                    {pageTitle(node)}
                  </span>
                ) : (
                  <Link
                    href={routes.page(workspaceId, node.id)}
                    className="truncate hover:text-foreground"
                  >
                    {pageTitle(node)}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </nav>

        <ul aria-label="Also here" className="flex -space-x-1.5">
          {people.map((person) => (
            <li
              key={person.id}
              title={person.name}
              className="grid size-6 place-items-center rounded-full text-[11px] font-semibold text-white ring-2 ring-background"
              style={{ background: person.color }}
            >
              <span aria-hidden>{person.name[0]?.toUpperCase()}</span>
              <span className="sr-only">{person.name}</span>
            </li>
          ))}
        </ul>
        <p
          role="status"
          title={state.hint}
          className={cn("flex items-center gap-1 text-xs whitespace-nowrap", state.tone)}
        >
          {status === "offline" && <OfflineIcon className="size-3.5" aria-hidden />}
          {state.label}
          {!editable && status === "synced" && " · View only"}
        </p>
        {page.access === "full" && (
          <Button variant="ghost" size="sm" onClick={() => setSharing(true)}>
            <ShareIcon aria-hidden />
            Share
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label="Favorite"
          aria-pressed={!!page.favorite}
          onClick={() => void setFavorite(page, !page.favorite)}
        >
          <FavoriteIcon className={cn(page.favorite && "fill-current text-warning")} />
        </Button>
        {waiting > 0 && (
          <Button variant="outline" size="sm" onClick={() => setTriage(true)}>
            Requests
            <span className="rounded-full bg-primary px-1.5 text-xs text-primary-foreground">
              {waiting}
            </span>
          </Button>
        )}
        {editable && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Forms"
            className="max-sm:hidden" // building these needs a wide screen
            onClick={() => setForms(true)}
          >
            <FormIcon />
          </Button>
        )}
        {editable && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Buttons and automations"
            className="max-sm:hidden" // building these needs a wide screen
            onClick={() => setAutomations(true)}
          >
            <AutomationIcon />
          </Button>
        )}
        {editable && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Page history"
            className="max-sm:hidden"
            onClick={() => setHistory(true)}
          >
            <HistoryIcon />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          aria-label="Comments"
          aria-pressed={showComments}
          onClick={() => setShowComments((shown) => !shown)}
        >
          <CommentIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Export as PDF"
          onClick={() => void exportPdf()}
        >
          <PdfIcon />
        </Button>
      </header>

      <div className="flex min-h-0 flex-1">
        <main className="min-w-0 flex-1 overflow-y-auto">
          <article
            ref={article}
            className="mx-auto w-full max-w-(--doc-width) px-5 pt-12 pb-40 has-[.z-database]:max-w-6xl md:px-10"
          >
            <TitleInput key={page.id} page={page} editable={editable} />
            <Backlinks pageId={page.id} workspaceId={workspaceId} />
            {editable && <PageButtons pageId={page.id} />}
            <CollabEditor
              pageId={page.id}
              user={{ id: user.id, name: user.displayName }}
              editable={editable}
              commentsHost={commentsHost}
              handleRef={handle}
              people={roster}
              onEmpty={setEmpty}
              onStatus={setStatus}
              onPresence={setPeople}
              onAccessChanged={() => void refresh(`/workspaces/${workspaceId}/pages`)}
            />
            {empty && editable && status === "synced" && (
              <div
                role="group"
                aria-label="Start with a template"
                className="mt-8 flex flex-wrap items-center gap-2 text-sm text-muted-foreground"
              >
                Start with
                {TEMPLATES.map((template) => (
                  <Button
                    key={template.id}
                    variant="outline"
                    size="sm"
                    onClick={() => handle.current?.applyTemplate(template.id)}
                  >
                    {template.name}
                  </Button>
                ))}
              </div>
            )}
          </article>
        </main>
        {/* Always mounted so the editor can render threads into it; hidden when closed. */}
        <aside
          aria-label="Comments"
          hidden={!showComments}
          className="w-80 max-w-full shrink-0 overflow-y-auto border-l bg-surface-sunken p-3 max-md:fixed max-md:inset-y-0 max-md:right-0 max-md:z-(--layer-drawer) max-md:shadow-overlay"
        >
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Comments</h2>
            <Button variant="ghost" size="sm" onClick={() => setShowComments(false)}>
              Close
            </Button>
          </div>
          {editable && (
            <form
              className="mb-3 grid gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const field = event.currentTarget.elements.namedItem(
                  "body",
                ) as HTMLTextAreaElement;
                const added =
                  !!field.value.trim() &&
                  !!handle.current?.addComment(field.value.trim());
                setCommentHint(!added);
                if (added) field.value = "";
              }}
            >
              <textarea
                name="body"
                aria-label="New comment"
                placeholder="Select text in the page, then comment…"
                rows={2}
                required
                className="rounded-md border border-input bg-surface-raised p-2 text-sm"
              />
              {commentHint && (
                <p role="alert" className="text-xs text-danger">
                  Select the text you want to comment on first.
                </p>
              )}
              <Button type="submit" size="sm" className="justify-self-start">
                Comment
              </Button>
            </form>
          )}
          <div ref={commentsHost} />
        </aside>
      </div>
      <FormsDialog
        pageId={page.id}
        databases={() => handle.current?.databases() ?? []}
        open={forms}
        onClose={() => setForms(false)}
      />
      <HistoryDialog pageId={page.id} open={history} onClose={() => setHistory(false)} />
      <AutomationsDialog
        pageId={page.id}
        databases={() => handle.current?.databases() ?? []}
        people={roster}
        open={automations}
        onClose={() => setAutomations(false)}
      />
      <RequestsDialog
        pageId={page.id}
        databases={() => handle.current?.databases() ?? []}
        open={triage}
        onClose={() => setTriage(false)}
      />
      <ShareDialog
        page={page}
        currentUserId={user.id}
        open={sharing}
        onClose={() => setSharing(false)}
      />
    </>
  );
}

/** The page title: a plain field saved shortly after typing stops (last writer wins). */
function TitleInput({ page, editable }: { page: PageNode; editable: boolean }) {
  const [title, setTitle] = useState(page.title);
  const latest = useRef(page);
  useEffect(() => {
    latest.current = page;
  });

  useEffect(() => {
    if (title === latest.current.title) return;
    const timer = setTimeout(() => void updatePage(latest.current, { title }), 400);
    return () => clearTimeout(timer);
  }, [title]);
  // Leaving the page within that delay must not lose the last keystrokes.
  const typed = useRef(title);
  useEffect(() => {
    typed.current = title;
  });
  useEffect(
    () => () => {
      if (typed.current !== latest.current.title) {
        void updatePage(latest.current, { title: typed.current });
      }
    },
    [],
  );

  return (
    <input
      aria-label="Page title"
      value={title}
      readOnly={!editable}
      placeholder="Untitled"
      maxLength={500}
      onChange={(event) => setTitle(event.target.value)}
      className="mb-4 w-full bg-transparent text-4xl font-bold tracking-tight outline-none placeholder:text-muted-foreground/60"
    />
  );
}

/**
 * Pages that link here (a link is a hyperlink to a page's address, for example pasted from
 * "Copy link to this page"). Re-read when the page opens; the list follows the index, a few
 * seconds behind the documents.
 */
function Backlinks({ pageId, workspaceId }: { pageId: string; workspaceId: string }) {
  const { data } = useQuery<{ id: string; title: string }[]>(
    `/pages/${pageId}/backlinks`,
  );
  if (!data?.length) return null;
  return (
    <nav
      aria-label="Linked from"
      className="mb-4 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"
    >
      Linked from
      {data.map((source) => (
        <Link
          key={source.id}
          href={routes.page(workspaceId, source.id)}
          className="rounded-full bg-selected px-2 py-0.5 font-medium text-selected-foreground hover:underline"
        >
          {pageTitle(source)}
        </Link>
      ))}
    </nav>
  );
}
