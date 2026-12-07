"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";

import { AddIcon, FavoriteIcon, PageIcon, TasksIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { routes } from "@/config/routes";
import { useUser } from "@/features/auth";

import {
  createPage,
  type PageNode,
  pageTitle,
  refreshPages,
  useMyWork,
  usePages,
  useWorkspaces,
} from "./data";
import { WorkList } from "./my-work";

/** The workspace's start screen: where I was, what I starred, what is assigned to me. */
export function Overview() {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const { data: pages } = usePages(workspaceId);
  const { data: work } = useMyWork(workspaceId);
  const router = useRouter();
  const user = useUser();
  const role = useWorkspaces().data?.find((item) => item.id === workspaceId)?.role;
  // Visit times change whenever a page is opened; re-read them when coming back here.
  useEffect(() => void refreshPages(workspaceId), [workspaceId]);

  const recent = (pages ?? [])
    .filter((page) => page.visitedAt)
    .toSorted((a, b) => (b.visitedAt ?? "").localeCompare(a.visitedAt ?? ""))
    .slice(0, 6);
  const starred = (pages ?? []).filter((page) => page.favorite);

  return (
    <>
      <header className="flex h-14 shrink-0 items-center border-b pr-3 pl-14 md:pl-4">
        <h1 className="text-sm font-medium">Home</h1>
      </header>
      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid w-full max-w-4xl gap-8 px-5 py-8 md:px-10">
          <section className="relative overflow-hidden rounded-2xl bg-brand p-6 text-primary-foreground shadow-raised sm:p-8">
            <div
              aria-hidden
              className="absolute -top-16 -right-10 size-56 rounded-full bg-white/10 blur-2xl"
            />
            <p className="relative text-2xl font-semibold tracking-tight">
              Welcome back, {user.displayName.split(" ")[0]}
            </p>
            <p className="relative mt-1 text-sm opacity-85">
              Pick a page from the sidebar, or create a new one.
            </p>
            <dl className="relative mt-6 flex flex-wrap gap-x-8 gap-y-3 text-sm">
              {(
                [
                  ["Pages", pages?.length, PageIcon],
                  ["Favorites", starred.length, FavoriteIcon],
                  ["Assigned to me", work?.length, TasksIcon],
                ] as const
              ).map(([label, count, Icon]) => (
                <div key={label} className="flex items-center gap-2.5">
                  <span className="grid size-9 place-items-center rounded-lg bg-white/15">
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <div>
                    <dd className="text-lg leading-none font-semibold tabular-nums">
                      {count ?? "–"}
                    </dd>
                    <dt className="text-xs opacity-80">{label}</dt>
                  </div>
                </div>
              ))}
            </dl>
            {role && role !== "guest" && (
              <Button
                variant="outline"
                className="relative mt-6 border-transparent text-foreground"
                onClick={() =>
                  void createPage(workspaceId).then((page) =>
                    router.push(routes.page(workspaceId, page.id)),
                  )
                }
              >
                <AddIcon aria-hidden />
                Create a page
              </Button>
            )}
          </section>
          <Cards title="Recently opened" pages={recent} workspaceId={workspaceId} />
          <Cards title="Favorites" pages={starred} workspaceId={workspaceId} />
          {!!work?.length && (
            <section aria-labelledby="home-work" className="grid gap-2">
              <h2
                id="home-work"
                className="flex items-baseline gap-3 text-sm font-semibold"
              >
                Assigned to me
                {work.length > 5 && (
                  <Link
                    href={routes.myWork(workspaceId)}
                    className="font-normal text-muted-foreground hover:text-foreground"
                  >
                    All {work.length}
                  </Link>
                )}
              </h2>
              <WorkList workspaceId={workspaceId} rows={work.slice(0, 5)} />
            </section>
          )}
        </div>
      </main>
    </>
  );
}

function Cards(props: { title: string; pages: PageNode[]; workspaceId: string }) {
  if (props.pages.length === 0) return null;
  return (
    <section aria-label={props.title} className="grid gap-3">
      <h2 className="text-sm font-semibold">{props.title}</h2>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-3">
        {props.pages.map((page) => (
          <li key={page.id}>
            <Link
              href={routes.page(props.workspaceId, page.id)}
              className="flex h-full items-center gap-3 rounded-xl border bg-surface-raised p-3 text-sm transition-[box-shadow,border-color] hover:border-border-strong hover:shadow-raised"
            >
              <span
                className="grid size-9 shrink-0 place-items-center rounded-lg bg-selected text-selected-foreground [&_svg]:size-4"
                aria-hidden
              >
                {page.icon ?? <PageIcon />}
              </span>
              <span className="truncate font-medium">{pageTitle(page)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
