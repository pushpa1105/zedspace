"use client";

import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  AddIcon,
  AppearanceIcon,
  HomeIcon,
  InboxIcon,
  MenuIcon,
  PeopleIcon,
  SearchIcon,
  SignOutIcon,
  TasksIcon,
  TrashIcon,
} from "@/components/icons";
import { AppearanceDialog } from "@/components/layout/appearance";
import { Logo } from "@/components/layout/brand";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import { routes } from "@/config/routes";
import { DevicesDialog, useSession, useUser } from "@/features/auth";
import { useTheme } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";

import {
  createPage,
  pageTitle,
  refreshMembers,
  useInbox,
  usePages,
  useWorkspaces,
} from "./data";
import { InboxDialog } from "./inbox-dialog";
import { MembersDialog } from "./members-dialog";
import { PageTree } from "./page-tree";
import { type Command, SearchDialog } from "./search-dialog";
import { Teamspaces } from "./teamspaces";
import { TrashDialog } from "./trash-dialog";

const WIDTH_KEY = "zed.sidebar.width";
/** A sidebar entry; the current one is a raised pill in the accent colour. */
const navItem =
  "flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-hover hover:text-foreground aria-[current]:bg-surface-raised aria-[current]:text-selected-foreground aria-[current]:shadow-raised";
const sectionTitle =
  "text-[0.6875rem] font-semibold tracking-wider text-muted-foreground uppercase";
const [MIN_WIDTH, MAX_WIDTH, DEFAULT_WIDTH] = [200, 480, 260];
const clampWidth = (width: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, width));

/**
 * The workspace frame: a resizable navigation sidebar beside the content. Below the `md`
 * breakpoint the sidebar becomes a drawer opened from the menu button.
 */
export function WorkspaceShell({ children }: { children: ReactNode }) {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const router = useRouter();
  const user = useUser();
  const { signOut } = useSession();
  const { data: workspaces, error } = useWorkspaces();
  const { data: pages } = usePages(workspaceId);
  const unread =
    useInbox(workspaceId).data?.filter((notice) => !notice.readAt).length ?? 0;
  const workspace = workspaces?.find((item) => item.id === workspaceId);
  const members = useRef<HTMLDialogElement>(null);
  const [dialog, setDialog] = useState<
    "search" | "trash" | "appearance" | "inbox" | "devices" | null
  >(null);

  // Ctrl/Cmd+K opens search from anywhere in the workspace.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setDialog("search");
      }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  // The drawer is open only for the path it was opened on, so any navigation closes it.
  const pathname = usePathname();
  const [drawerPath, setDrawerPath] = useState<string | null>(null);
  const drawerOpen = drawerPath === pathname;
  const setDrawerOpen = (open: boolean) => setDrawerPath(open ? pathname : null);
  const [width, setWidth] = useState(DEFAULT_WIDTH);

  useEffect(() => {
    const saved = Number(localStorage.getItem(WIDTH_KEY));
    // Reading the stored width after hydration keeps server and client markup identical.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved) setWidth(clampWidth(saved));
  }, []);
  useEffect(() => {
    if (workspace) localStorage.setItem("zed.workspace", workspace.id);
  }, [workspace]);
  // Not a member (any more): fall back to the workspace picker.
  useEffect(() => {
    if ((workspaces && !workspace) || error) router.replace(routes.workspaces);
  }, [workspaces, workspace, error, router]);

  const resize = (next: number) => {
    setWidth(clampWidth(next));
    localStorage.setItem(WIDTH_KEY, String(clampWidth(next)));
  };
  const onDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) resize(event.clientX);
  };
  const onResizeKey = (event: KeyboardEvent) => {
    if (event.key === "ArrowLeft") resize(width - 16);
    if (event.key === "ArrowRight") resize(width + 16);
  };

  const theme = useTheme();
  // The dialog stays mounted, so the list is re-read each time it opens.
  const openMembers = () => {
    void refreshMembers(workspaceId);
    members.current?.showModal();
  };
  // A dialog closes only itself: a command may already have opened the next one.
  const closing = (name: typeof dialog) => () =>
    setDialog((current) => (current === name ? null : current));
  if (!workspace) return null;
  const canCreate = workspace.role !== "guest";
  const newPage = () =>
    void createPage(workspaceId).then((page) =>
      router.push(routes.page(workspaceId, page.id)),
    );
  // What the palette (Ctrl/Cmd+K) offers besides pages; people only get what they may do.
  const commands: Command[] = [
    ...(canCreate ? [{ label: "New page", run: newPage }] : []),
    ...(pathname.includes("/p/")
      ? [
          {
            label: "Copy link to this page",
            run: () => void navigator.clipboard.writeText(location.href),
          },
        ]
      : []),
    { label: "Go to Home", run: () => router.push(routes.workspace(workspaceId)) },
    { label: "Go to My work", run: () => router.push(routes.myWork(workspaceId)) },
    { label: "Open inbox", run: () => setDialog("inbox") },
    { label: "Open trash", run: () => setDialog("trash") },
    { label: "Change appearance", run: () => setDialog("appearance") },
    {
      label: "Switch between light and dark",
      run: () => theme.setPreference(theme.resolved === "dark" ? "light" : "dark"),
    },
    ...(canCreate ? [{ label: "Invite people", run: () => openMembers() }] : []),
    { label: "Devices and sessions", run: () => setDialog("devices") },
    { label: "Sign out", run: () => void signOut() },
  ];

  return (
    <div
      className="flex h-dvh bg-surface-sunken"
      style={{ "--sidebar-width": `${width}px` } as React.CSSProperties}
    >
      {drawerOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 z-(--layer-drawer) bg-black/40 md:hidden"
          onClick={() => setDrawerOpen(false)}
        />
      )}
      <nav
        aria-label="Workspace"
        className={cn(
          "fixed inset-y-0 left-0 z-(--layer-drawer) flex w-[min(20rem,85vw)] flex-col bg-surface-sunken transition-transform max-md:border-r max-md:shadow-overlay md:static md:w-(--sidebar-width) md:translate-x-0",
          !drawerOpen && "-translate-x-full",
        )}
      >
        <div className="flex h-16 items-center gap-2.5 px-4">
          <Logo label={workspace.name[0]?.toUpperCase()} />
          {workspaces && workspaces.length > 1 ? (
            <select
              aria-label="Switch workspace"
              value={workspace.id}
              onChange={(event) => router.push(routes.workspace(event.target.value))}
              className="min-w-0 flex-1 truncate bg-transparent text-sm font-semibold"
            >
              {workspaces.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">
                {workspace.name}
              </span>
              <span className="block text-xs text-muted-foreground capitalize">
                {workspace.role}
              </span>
            </span>
          )}
        </div>

        <div className="grid gap-0.5 px-3 pb-1">
          <Link
            href={routes.workspace(workspaceId)}
            aria-current={pathname === routes.workspace(workspaceId) ? "page" : undefined}
            className={navItem}
          >
            <HomeIcon className="size-4" aria-hidden />
            Home
          </Link>
          <Link
            href={routes.myWork(workspaceId)}
            aria-current={pathname === routes.myWork(workspaceId) ? "page" : undefined}
            className={navItem}
          >
            <TasksIcon className="size-4" aria-hidden />
            My work
          </Link>
          <button type="button" className={navItem} onClick={() => setDialog("inbox")}>
            <InboxIcon className="size-4" aria-hidden />
            <span className="flex-1 text-left">Inbox</span>
            {unread > 0 && (
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[0.6875rem] font-semibold text-primary-foreground">
                {unread}
                <span className="sr-only"> unread</span>
              </span>
            )}
          </button>
          {(
            [
              ["search", "Search", SearchIcon, "Ctrl K"],
              ["trash", "Trash", TrashIcon, ""],
              ["appearance", "Appearance", AppearanceIcon, ""],
            ] as const
          ).map(([key, label, Icon, hint]) => (
            <button
              key={key}
              type="button"
              className={navItem}
              onClick={() => setDialog(key)}
            >
              <Icon className="size-4" aria-hidden />
              <span className="flex-1 text-left">{label}</span>
              {hint && (
                <kbd className="rounded-md border bg-surface-raised px-1.5 py-0.5 font-sans text-[0.6875rem] font-normal max-md:hidden">
                  {hint}
                </kbd>
              )}
            </button>
          ))}
        </div>

        {pages?.some((page) => page.favorite) && (
          <section aria-labelledby="nav-favorites" className="px-3 pt-4">
            <h2 id="nav-favorites" className={cn(sectionTitle, "px-2.5 pb-1.5")}>
              Favorites
            </h2>
            <ul className="grid gap-px">
              {pages
                .filter((page) => page.favorite)
                .map((page) => (
                  <li key={page.id}>
                    <Link
                      href={routes.page(workspaceId, page.id)}
                      className="flex h-8 items-center rounded-lg px-2.5 text-sm hover:bg-hover"
                    >
                      <span className="truncate">{pageTitle(page)}</span>
                    </Link>
                  </li>
                ))}
            </ul>
          </section>
        )}

        <Teamspaces workspaceId={workspaceId} canCreate={canCreate} />

        <div className="flex items-center justify-between px-3 pt-4 pb-1">
          <h2 className={cn(sectionTitle, "px-2.5")}>Pages</h2>
          {canCreate && (
            <button
              type="button"
              aria-label="New page"
              className="grid size-6 place-items-center rounded-md text-muted-foreground hover:bg-hover hover:text-foreground"
              onClick={newPage}
            >
              <AddIcon className="size-4" />
            </button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-4">
          {pages?.length === 0 && (
            <p className="px-2 py-1 text-sm text-muted-foreground">
              {canCreate
                ? "No pages yet. Create the first one."
                : "Nothing is shared with you yet."}
            </p>
          )}
          {pages && <PageTree pages={pages} workspaceId={workspaceId} />}
        </div>

        <div className="m-2 flex items-center gap-1 rounded-xl border bg-surface-raised p-1.5 shadow-raised">
          <span
            aria-hidden
            className="grid size-8 shrink-0 place-items-center rounded-full bg-selected text-xs font-semibold text-selected-foreground"
          >
            {user.displayName[0]?.toUpperCase()}
          </span>
          <button
            type="button"
            aria-label="Devices and sessions"
            title={user.email}
            className="min-w-0 flex-1 rounded-md px-1 text-left leading-tight hover:bg-hover"
            onClick={() => setDialog("devices")}
          >
            <span className="block truncate text-sm font-medium">{user.displayName}</span>
            <span className="block truncate text-xs text-muted-foreground">
              {user.email}
            </span>
          </button>
          {canCreate && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="People and invites"
              onClick={() => openMembers()}
            >
              <PeopleIcon />
            </Button>
          )}
          <ThemeToggle />
          <Button
            variant="ghost"
            size="icon"
            aria-label="Sign out"
            onClick={() => void signOut()}
          >
            <SignOutIcon />
          </Button>
        </div>
      </nav>

      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize sidebar"
        aria-valuenow={width}
        aria-valuemin={MIN_WIDTH}
        aria-valuemax={MAX_WIDTH}
        tabIndex={0}
        className="hidden w-1 shrink-0 cursor-col-resize touch-none hover:bg-border-strong focus-visible:bg-ring md:block"
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={onDrag}
        onKeyDown={onResizeKey}
      />

      {/* The content is a sheet on the canvas, as in the "inset" dashboard layout. */}
      <div className="flex min-w-0 flex-1 flex-col bg-surface md:my-2 md:mr-2 md:overflow-hidden md:rounded-2xl md:border md:shadow-raised">
        <Button
          variant="ghost"
          size="icon"
          aria-label="Open navigation"
          className="absolute top-2.5 left-2 z-(--layer-sticky) md:hidden"
          onClick={() => setDrawerOpen(true)}
        >
          <MenuIcon />
        </Button>
        {children}
      </div>

      <MembersDialog ref={members} workspace={workspace} currentUserId={user.id} />
      <AppearanceDialog open={dialog === "appearance"} onClose={closing("appearance")} />
      <DevicesDialog open={dialog === "devices"} onClose={closing("devices")} />
      <InboxDialog
        workspaceId={workspaceId}
        open={dialog === "inbox"}
        onClose={closing("inbox")}
      />
      <SearchDialog
        workspaceId={workspaceId}
        commands={commands}
        open={dialog === "search"}
        onClose={closing("search")}
      />
      <TrashDialog
        workspaceId={workspaceId}
        open={dialog === "trash"}
        onClose={closing("trash")}
      />
    </div>
  );
}
