# ADR 0008 · Databases live in page documents

Date: 2026-11-27 · Status: accepted

## Context

Milestone 2 needs databases (properties, table/board/calendar views, filters, relations). The
supplied editor package `@buffmomo/zeditor` already implements them as `database` and `db_row`
blocks, with formulas, relations, rollups, six view types and a command API, and they
synchronise through the same Yjs document as text. The project brief says to use the supplied
packages wherever they match and not to build a competing subsystem.

## Decision

A database **is a block in a page's document**. There are no `databases`, `properties` or
`views` tables and no row API. The server never edits a database; it only reads documents.

For questions that span pages, the server keeps a **derived read model**, rebuilt from the
document about 3 s after an edit and on every fold of the update log:

- `pages.search_text`: plain text for full-text search.
- `page_rows`: one line per database row (title, assignees, first select = status, first date
  = due) for "My work".

Both can be dropped and rebuilt from `page_snapshots` + `page_updates`; nothing reads them as
the source of truth. Access is enforced on the page: whoever may open the page may see its
databases, and the read model is always intersected with the caller's visible pages.

One extension of ours: the property type `member` ("Assignee", workspace member ids), registered
through the package's `registerDbPropertyType` in the web app (cell UI) and in the API (so the
engine keeps the type when reading).

## Consequences

Good: almost no database code of our own; concurrent edits merge like any other content;
history, comments, search and export work on rows without extra work.

Limits we accept, all inherited from the package (tracked in the feature matrix):

- No linked views of one database on another page, no relations across pages (DB-09).
- Every row is in the document and in the DOM: fine for hundreds of rows, not for 100,000 (DB-16).
- Row cells are one attribute: simultaneous edits to two cells of the same row keep only one
  (DB-15). Views, including the active tab, are shared by everyone on the page (DB-08).
- A row has no URL, permissions or metadata of its own (DB-01, DB-03, DB-19).
- The read model lags by a few seconds and only knows the columns listed above.

If these limits become blocking, the alternative is server-side databases (rows as pages,
`jsonb` values, SQL filters). That would replace the package's database UI, so it should be
decided together with the package author, not worked around.
