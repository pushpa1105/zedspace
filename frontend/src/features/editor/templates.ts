import { dbViews, markdownToBlocks, type ZEditor } from "@buffmomo/zeditor";

const STATUS = {
  name: "Status",
  type: "select",
  options: [
    { id: "todo", name: "To do", color: "gray" },
    { id: "doing", name: "In progress", color: "blue" },
    { id: "done", name: "Done", color: "green" },
  ],
} as const;
const PRIORITY = {
  name: "Priority",
  type: "select",
  options: [
    { id: "high", name: "High", color: "red" },
    { id: "medium", name: "Medium", color: "yellow" },
    { id: "low", name: "Low", color: "gray" },
  ],
} as const;

const databases = (z: ZEditor) =>
  z.editor.doc.blocks.filter((block) => block.type === "database");
const firstBlock = (z: ZEditor) => {
  const id = z.editor.doc.blocks[0]?.id;
  return id ? { replace: id } : undefined;
};

/** A task board with table and calendar views of the same rows. */
function tasks(
  z: ZEditor,
  at: { replace?: string; after?: string } | undefined,
  project?: string,
) {
  z.commands.insertDatabase("board", {
    title: "Tasks",
    properties: [
      { name: "Task", type: "title" },
      { ...STATUS, options: [...STATUS.options] },
      { name: "Assignee", type: "member" },
      { name: "Due", type: "date" },
      { ...PRIORITY, options: [...PRIORITY.options] },
      { name: "Estimate", type: "number" },
      ...(project
        ? [{ name: "Project", type: "relation", relation: { database: project } }]
        : []),
    ],
    rows: [{ Task: "First task", Status: "To do" }],
    at,
  });
  const db = databases(z).at(-1);
  if (!db) return;
  z.commands.dbAddView(db.id, "table", "All tasks");
  z.commands.dbAddView(db.id, "calendar", "Calendar");
  const board = dbViews(db)[0];
  if (board) z.commands.dbSetView(db.id, board.id);
}

/** Inserting a database leaves the caret in its first row, which shows that row opened. */
function closeRows(z: ZEditor) {
  z.editor.setSelection(null);
  for (const db of databases(z)) {
    for (const row of db.children ?? []) z.commands.dbOpenRow(row.id, false);
  }
}

/** What an empty page can start from. Everything is inserted through editor commands. */
export const TEMPLATES: { id: string; name: string; apply: (z: ZEditor) => void }[] = [
  {
    id: "tasks",
    name: "Task board",
    apply: (z) => {
      tasks(z, firstBlock(z));
      closeRows(z);
    },
  },
  {
    id: "projects",
    name: "Projects and tasks",
    apply: (z) => {
      z.commands.insertDatabase("table", {
        title: "Projects",
        properties: [
          { name: "Project", type: "title" },
          { ...STATUS, options: [...STATUS.options] },
          { name: "Owner", type: "member" },
          { name: "Target date", type: "date" },
        ],
        rows: [{ Project: "First project", Status: "To do" }],
        at: firstBlock(z),
      });
      const projects = databases(z)[0];
      if (projects) tasks(z, { after: projects.id }, projects.id);
      closeRows(z);
    },
  },
  {
    id: "notes",
    name: "Meeting notes",
    apply: (z) =>
      z.commands.insertBlocks(
        markdownToBlocks(
          z.editor.schema,
          "## Attendees\n\n- \n\n## Agenda\n\n1. \n\n## Decisions\n\n- \n\n## Action items\n\n- [ ] ",
        ),
        firstBlock(z),
      ),
  },
];
