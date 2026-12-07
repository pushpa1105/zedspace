"use client";

import "@buffmomo/zeditor/style.css";

import { createComments, createEditor, createReviewPanel } from "@buffmomo/zeditor";
import {
  Awareness,
  connectSync,
  createCollab,
  Y,
  yCommentStore,
} from "@buffmomo/zeditor/collab";
import { type RefObject, useEffect, useRef } from "react";

import type { DatabaseRef } from "@/features/forms";
import { useTheme } from "@/hooks/use-theme";

import { pageTransport } from "./collab-transport";
import { setPeople } from "./member-property";
import { TEMPLATES } from "./templates";

export type SyncStatus =
  "connecting" | "saving" | "synced" | "reconnecting" | "offline" | "revoked";
export interface Collaborator {
  id: string;
  name: string;
  color: string;
}

/** A stable, readable colour per person, in both themes. */
export const colorFor = (id: string) => {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return `oklch(0.62 0.15 ${hash})`;
};

interface BlockLike {
  id: string;
  type: string;
  attrs?: Record<string, unknown>;
  children?: BlockLike[];
}
const databasesIn = (blocks: BlockLike[]): DatabaseRef[] =>
  blocks.flatMap((block) => [
    ...(block.type === "database"
      ? [
          {
            id: block.id,
            title: String(block.attrs?.title ?? ""),
            properties: (block.attrs?.properties ?? []) as DatabaseRef["properties"],
            rows: (block.children ?? []).map((row) => ({
              id: row.id,
              title: String((row.attrs?.cells as { title?: string })?.title ?? ""),
            })),
          },
        ]
      : []),
    ...databasesIn(block.children ?? []),
  ]);

interface Props {
  pageId: string;
  user: { id: string; name: string };
  editable: boolean;
  /** Where the comment threads render (a panel owned by the page layout). */
  commentsHost: RefObject<HTMLElement | null>;
  onStatus: (status: SyncStatus) => void;
  onPresence: (people: Collaborator[]) => void;
  /** The server says our access changed: re-read the page. */
  onAccessChanged: () => void;
  /** The document has no content yet (offer templates). */
  onEmpty: (empty: boolean) => void;
  /** Workspace members, for "Assignee" cells in databases. */
  people: { id: string; name: string }[];
  handleRef: RefObject<EditorHandle | null>;
}

export interface EditorHandle {
  /** Starts a comment thread on the current text selection. False when nothing is selected. */
  addComment: (body: string) => boolean;
  applyTemplate: (id: string) => void;
  /** Databases currently in the document, in order. */
  databases: () => DatabaseRef[];
}

/**
 * One collaborative document. Everything is created and torn down in a single effect:
 * Y.Doc → editor (@buffmomo/zeditor) → Yjs binding → WebSocket sync. Content only ever
 * travels as Yjs updates; there is no "save document" request that could overwrite
 * someone else's work.
 */
export function CollabEditor({
  pageId,
  user,
  editable,
  commentsHost,
  onStatus,
  onPresence,
  onAccessChanged,
  onEmpty,
  people,
  handleRef,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const { resolved } = useTheme();
  const instance = useRef<ReturnType<typeof createEditor>>(null);
  // Callbacks may change identity every render; the effect must not re-run for that.
  const handlers = useRef({ onStatus, onPresence, onAccessChanged, onEmpty });
  useEffect(() => {
    handlers.current = { onStatus, onPresence, onAccessChanged, onEmpty };
  });

  // Names for "Assignee" cells; a changed member list must not rebuild the editor.
  useEffect(() => setPeople(people), [people]);

  useEffect(() => {
    if (!host.current) return;
    const me = { ...user, color: colorFor(user.id) };
    const doc = new Y.Doc();
    const awareness = new Awareness(doc);
    const editor = createEditor({
      element: host.current,
      mode: "block",
      readOnly: true, // until the first sync, so nobody types into a document that isn't there yet
      placeholder: "Write, or type / for commands",
      ui: { toolbar: false, statusBar: false, pageTabs: false },
      features: { pages: false },
    });
    instance.current = editor;

    let revoked = false;
    let saving = false;
    let everSynced = false;
    const transport = pageTransport(pageId, {
      revoked: () => {
        revoked = true;
        editor.setReadOnly(true);
        handlers.current.onStatus("revoked");
      },
      accessChanged: () => handlers.current.onAccessChanged(),
      // Viewers send nothing that is stored, so nothing of theirs is ever "saving".
      saving: (busy) => {
        saving = editable && busy;
        report();
      },
    });
    const sync = connectSync(doc, awareness, transport);
    const collab = createCollab(editor.editor, {
      doc,
      awareness,
      user: me,
      permissions: { canEdit: () => editable },
    });
    const comments = createComments(editor.editor, {
      store: yCommentStore(doc),
      user: me,
      permissions: { canComment: () => editable, canModerate: () => editable },
    });
    handleRef.current = {
      addComment: (body) => comments.addThread(body) !== null,
      applyTemplate: (id) => TEMPLATES.find((item) => item.id === id)?.apply(editor),
      databases: () => databasesIn(editor.getJSON().blocks),
    };
    const offEmpty = editor.subscribe(() =>
      handlers.current.onEmpty(editor.getState().isEmpty),
    );
    const panel = commentsHost.current
      ? createReviewPanel(editor.editor, commentsHost.current, { comments })
      : null;

    function report() {
      if (revoked) return;
      if (sync.synced) {
        if (!everSynced && editable && collab.isEmpty()) collab.seed();
        // A link from "My work" points at one database row: open it.
        const row = /^#row-(\w+)$/.exec(location.hash)?.[1];
        if (!everSynced && row) editor.commands.dbOpenRow(row);
        everSynced = true;
        editor.setReadOnly(!editable);
        handlers.current.onEmpty(editor.getState().isEmpty);
        handlers.current.onStatus(saving ? "saving" : "synced");
      } else if (!navigator.onLine) handlers.current.onStatus("offline");
      else handlers.current.onStatus(everSynced ? "reconnecting" : "connecting");
    }
    const offStatus = sync.onStatus(report);
    const offPresence = collab.onPresence((states) => {
      const people = new Map(states.map(({ user: peer }) => [peer.id, peer]));
      people.delete(me.id); // my other tabs
      handlers.current.onPresence(
        [...people.values()].map((peer) => ({
          ...peer,
          color: peer.color ?? colorFor(peer.id),
        })),
      );
    });
    addEventListener("online", report);
    addEventListener("offline", report);
    report();
    transport.connect();

    return () => {
      removeEventListener("online", report);
      removeEventListener("offline", report);
      offStatus();
      handleRef.current = null;
      offEmpty();
      offPresence();
      sync.disconnect();
      sync.destroy();
      panel?.destroy();
      comments.destroy();
      collab.destroy();
      editor.destroy();
      awareness.destroy();
      doc.destroy();
      instance.current = null;
    };
    // `user` is identified by id; a new object with the same id must not rebuild the editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId, user.id, editable, commentsHost, handleRef]);

  // The editor themes itself through a data attribute; keep it on our light/dark switch.
  useEffect(() => {
    if (resolved && instance.current) instance.current.element.dataset.theme = resolved;
  }, [resolved, pageId, editable]);

  return <div ref={host} />;
}
