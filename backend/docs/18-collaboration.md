# 18 · Collaboration and durability

## Edits made by the server

`CollabService.edit(pageId, workspaceId, userId, change)` runs editor commands against the
room's document with a headless editor bound to it. The result is an ordinary Yjs update:
broadcast to everyone on the page, appended to the log, and durable before the call returns.
The caller is responsible for the access check. Forms use it today; automations and a public
API should use the same door, so there is still exactly one way content changes.

## Derived data

The document is the only source of truth. About 3 s after an accepted update (and whenever the
log is folded) the room renders its document once and stores the plain text
(`pages.search_text`) and its database rows (`page_rows`, see 16-data-model.md). A failure
there is logged and never interrupts editing.

## What was verified before building

`@buffmomo/zeditor@0.1.0` ships a Yjs binding (`/collab`) and a small sync protocol. Tested
against the real package before committing to it:

| Check                                                                                         | Result                                                                                                        |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Two peers through the package's own sync converge                                             | ✅ headless prototype, then two real browsers                                                                 |
| Server can read a document without a browser (`sharedBlocks`, `renderToHTML`, `renderToText`) | ✅ (basis for search and published pages)                                                                     |
| Markdown → document → Yjs → second peer → Markdown round trip                                 | ✅ identical                                                                                                  |
| Comments stored in the shared document (`yCommentStore`) and anchored as marks in the text    | ✅ survive edits and reloads                                                                                  |
| Two carets at the **same offset** typing at once                                              | ⚠️ converges, nothing lost, but characters interleave (matrix row E-07)                                       |
| TypeScript types under `moduleResolution: nodenext`                                           | ⚠️ the package's `.d.ts` use extensionless imports; some types degrade on the backend (works in the frontend) |

## One authoritative representation

A page's content **is** a Yjs document:

```
content(page) = page_snapshots.state  ⊕  every page_updates.update with id > upto_update_id
```

Yjs updates are commutative and idempotent, so applying one twice or out of order is harmless.
Nothing else writes content: there is no "save document" endpoint, so a stale client can only
merge. The block JSON the editor shows is a _view_ of this state.

## Wire protocol (`GET /collab?ticket=…`, binary frames)

First byte is the type; the rest is the payload. Types 0–3 are the package's `connectSync`
format; type 4 is ours, and the browser's transport keeps it away from the package.

| Byte | Name        | Payload                | Server behaviour                                                                |
| ---- | ----------- | ---------------------- | ------------------------------------------------------------------------------- |
| 0    | state       | sender's state vector  | reply with the missing update (1) and its own state vector (3)                  |
| 1    | update      | Yjs update             | if sender has `edit`: merge, relay to others, append to the log. Otherwise drop |
| 2    | awareness   | presence/cursor update | merge into the room's awareness, relay                                          |
| 3    | state reply | state vector           | (sent by the server on join; the client answers with an update)                 |

Close codes: `4403` access revoked (stop), `4401` access changed (re-read the page, reconnect),
`1011` server could not persist (reconnect and re-send), `1003` malformed data.

## Lifecycle of a room (`CollabService`)

1. **Ticket.** `POST /pages/:id/collab-ticket` → a 60-second JWT bound to user and page
   (browsers cannot set headers on a WebSocket). An access token is not accepted as a ticket.
2. **Connect.** Origin must be an allowed frontend; the ticket is verified and access is read
   again from the database.
3. **Open.** First peer loads snapshot + log into an in-memory `Y.Doc`. Concurrent joins share
   one load.
4. **Edit.** Merge → relay → queue the database append. Each room has one promise chain, so
   its writes happen strictly in order and never on the typing path.
5. **Compact.** After 200 updates and when the last peer leaves, one SQL statement stores the
   current state as the snapshot and deletes the log rows it covers. It runs inside the same
   queue: the state is encoded when the task runs, so it contains every row it deletes.
6. **Evict.** When the room is empty and its queue has drained it is removed from memory —
   unless someone joined meanwhile.

## Failure behaviour

| Failure                            | What happens                                                                                                                               |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Client loses the network           | Edits stay in the tab's Y.Doc; on reconnect both sides exchange what the other lacks. Status shows Offline / Reconnecting                  |
| Client reconnects with an old copy | Merged (tested: "merges a stale client")                                                                                                   |
| Database write fails               | Room is closed with 1011 and dropped from memory. Clients keep their edits and re-send them to the reloaded room. Nothing is silently lost |
| API restarts                       | Rooms are flushed on shutdown; anything not flushed is still in connected clients and is re-sent                                           |
| Tab closed while offline           | **Edits are lost today.** Local persistence (IndexedDB via the package's `persistDoc`) is row O-01                                         |
| Access removed mid-edit            | Socket closed with 4403; unsent edits are not accepted                                                                                     |

## Editor versions

The document layout inside Yjs belongs to the editor package and changed between 0.1.0 (text
per block) and 0.2.0 (one shared `flow`). The server never reads that layout: it uses
`sharedBlocks`, `createCollab` and editor commands only. Keep it that way, and keep the
package version the same in `backend/` and `frontend/`.

## Known limits

- **Single instance**: rooms live in process memory (see docs/architecture.md, "Scaling limits").
- **"Saved" means stored**: after an update is appended to `page_updates` the server sends
  its author a one-byte frame (type 4). The browser counts unconfirmed updates and shows
  "Saving…" until the count is zero. A dropped connection resets the count; the sync
  exchange on reconnect re-sends what the server lacks, and those updates are confirmed
  like any other.
- **History**: compaction discards individual updates, so a copy of the state is kept in
  `page_versions` when the log is folded (at most every 10 minutes per page, 30 days).
  Restoring a version is `CollabService.edit` with the editor's `setJSON(…, { history: true })`:
  an ordinary update on top of the current document, never a rewind of the stored state.
- **Schema migrations of documents**: the editor versions its document format (`DOC_VERSION`,
  extension `migrations`). When the format changes, migrate on load in the room and write a
  new snapshot; never rewrite the log in place.
- No per-connection message rate limit yet (frame size is capped at 8 MB).

## Structured data (planned, not built)

Database cells will **not** be CRDTs. Each property value is written with the row version it
was based on: different properties of one row merge; the same property is last-writer-wins and
the losing client is told so it can show the current value (row DB-15).
