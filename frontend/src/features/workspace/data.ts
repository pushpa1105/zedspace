"use client";

import { api } from "@/lib/api";
import { refresh, useQuery } from "@/lib/query";

export type WorkspaceRole = "guest" | "member" | "admin" | "owner";
export type Access = "view" | "comment" | "edit" | "full";

export interface Workspace {
  id: string;
  name: string;
  role: WorkspaceRole;
}

export interface PageNode {
  id: string;
  workspaceId: string;
  parentId: string | null;
  title: string;
  icon: string | null;
  visibility: "workspace" | "private";
  access: Access;
  /** Starred by me. */
  favorite?: boolean;
  /** When I last opened it (ISO). */
  visitedAt?: string | null;
}

export interface Member {
  userId: string;
  email: string;
  displayName: string;
  role: WorkspaceRole;
}

export const canEdit = (access: Access | undefined) =>
  access === "edit" || access === "full";
export const pageTitle = (page: Pick<PageNode, "title"> | undefined) =>
  page?.title || "Untitled";

const pagesPath = (workspaceId: string) => `/workspaces/${workspaceId}/pages`;

export const useWorkspaces = () => useQuery<Workspace[]>("/workspaces");
/** Every page of the workspace the user may see, flat and in sidebar order. */
export const usePages = (workspaceId: string) =>
  useQuery<PageNode[]>(pagesPath(workspaceId));
export const useMembers = (workspaceId: string | null) =>
  useQuery<Member[]>(workspaceId && `/workspaces/${workspaceId}/members`);
export const refreshMembers = (workspaceId: string) =>
  refresh(`/workspaces/${workspaceId}/members`);
export const refreshPages = (workspaceId: string) => refresh(pagesPath(workspaceId));

export async function createPage(workspaceId: string, parentId: string | null = null) {
  const page = await api<PageNode>(pagesPath(workspaceId), { body: { parentId } });
  await refreshPages(workspaceId);
  return page;
}

/** Saves a page field and patches the cached tree so every view updates at once. */
export async function updatePage(
  page: PageNode,
  patch: Partial<Pick<PageNode, "title" | "icon" | "visibility" | "parentId">>,
) {
  const saved = await api<PageNode>(`/pages/${page.id}`, {
    method: "PATCH",
    body: patch,
  });
  await refresh<PageNode[]>(pagesPath(page.workspaceId), (pages) =>
    pages?.map((item) => (item.id === saved.id ? { ...item, ...saved } : item)),
  );
  return saved;
}

/** Copies the page and its sub-pages; resolves to the copy's id. */
export async function duplicatePage(page: Pick<PageNode, "id" | "workspaceId">) {
  const copy = await api<{ id: string }>(`/pages/${page.id}/duplicate`, {
    method: "POST",
  });
  await refreshPages(page.workspaceId);
  return copy.id;
}

export async function trashPage(page: PageNode) {
  await api(`/pages/${page.id}`, { method: "DELETE" });
  await Promise.all([
    refreshPages(page.workspaceId),
    refresh(`/workspaces/${page.workspaceId}/trash`),
  ]);
}

// ── trash ──────────────────────────────────────────────────────────────────
const trashPath = (workspaceId: string) => `/workspaces/${workspaceId}/trash`;
export const useTrash = (workspaceId: string) =>
  useQuery<PageNode[]>(trashPath(workspaceId));

export async function restorePage(page: PageNode) {
  await api(`/pages/${page.id}/restore`, { method: "POST" });
  await Promise.all([
    refresh(trashPath(page.workspaceId)),
    refreshPages(page.workspaceId),
  ]);
}

export async function deletePage(page: PageNode) {
  await api(`/pages/${page.id}/permanent`, { method: "DELETE" });
  await refresh(trashPath(page.workspaceId));
}

export async function setFavorite(page: PageNode, favorite: boolean) {
  await api(`/pages/${page.id}/favorite`, { method: favorite ? "PUT" : "DELETE" });
  await refresh<PageNode[]>(pagesPath(page.workspaceId), (pages) =>
    pages?.map((item) => (item.id === page.id ? { ...item, favorite } : item)),
  );
}

// ── sharing ────────────────────────────────────────────────────────────────
export interface Grant {
  userId: string;
  displayName: string;
  email: string;
  level: Access;
  /** The parent page the access comes from; null when it was given on this page. */
  inheritedFrom: { id: string; title: string } | null;
}

const grantsPath = (pageId: string) => `/pages/${pageId}/grants`;
export const useGrants = (pageId: string) => useQuery<Grant[]>(grantsPath(pageId));

/** Share the page (and its sub-pages) with one person, or stop sharing with `null`. */
export async function setGrant(pageId: string, userId: string, level: Access | null) {
  await api(`${grantsPath(pageId)}/${userId}`, {
    method: level ? "PUT" : "DELETE",
    body: level ? { level } : undefined,
  });
  await refresh(grantsPath(pageId));
}

// ── search ─────────────────────────────────────────────────────────────────
export interface SearchHit {
  id: string;
  title: string;
  /** Matching text; hits are wrapped in ⟦ ⟧. */
  snippet: string;
  /** Titles of the visible ancestors, outermost first. */
  path: string[];
}

export const searchPages = (
  workspaceId: string,
  query: string,
  filters: { titleOnly: boolean; createdBy: string },
) =>
  api<SearchHit[]>(
    `/workspaces/${workspaceId}/search?${new URLSearchParams({
      q: query,
      ...(filters.titleOnly && { in: "title" }),
      ...(filters.createdBy && { by: filters.createdBy }),
    })}`,
  );

// ── my work ────────────────────────────────────────────────────────────────
export interface AssignedRow {
  pageId: string;
  pageTitle: string;
  rowId: string;
  databaseTitle: string;
  title: string;
  status: string | null;
  /** YYYY-MM-DD */
  due: string | null;
}

export const useMyWork = (workspaceId: string) =>
  useQuery<AssignedRow[]>(`/workspaces/${workspaceId}/my-work`);

// ── inbox ──────────────────────────────────────────────────────────────────
export interface Notice {
  id: string;
  kind: "assigned" | "form" | "accepted" | "declined" | "merged" | "automation";
  title: string;
  /** Null when I cannot see the page (the answer to my own request). */
  pageId: string | null;
  pageTitle: string;
  rowId: string | null;
  actorName: string | null;
  createdAt: string;
  readAt: string | null;
}

const inboxPath = (workspaceId: string) => `/workspaces/${workspaceId}/notifications`;
/** Re-read every 30 s and whenever the window regains focus. */
export const useInbox = (workspaceId: string) =>
  useQuery<Notice[]>(inboxPath(workspaceId), { everyMs: 30_000 });

/** Marks one notification read, or all of them. */
export async function markRead(workspaceId: string, id?: string) {
  await api(`${inboxPath(workspaceId)}/${id ? `${id}/` : ""}read`, { method: "POST" });
  await refresh(inboxPath(workspaceId));
}
