import { createHeadlessEditor } from '@buffmomo/zeditor/core';
import { extractLinks, extractRows } from './extract-rows.js';

const ME = '3f2b8c1e-1111-4222-8333-444455556666';

it('finds the pages a document links to, in nested blocks too, once each', () => {
  const id = '0196f3a0-0000-7000-8000-000000000201';
  const other = '0196f3a0-0000-7000-8000-000000000202';
  const link = (href: string) => ({ text: 'x', marks: { link: { href } } });
  const blocks = [
    { id: 'a', type: 'paragraph', content: [link(`http://app.test/w/1/p/${id}`), { text: 'y' }] },
    { id: 'e', type: 'paragraph', content: [{ text: `typed: http://app.test/w/1/p/${other}.` }] },
    {
      id: 'b',
      type: 'toggle',
      children: [
        { id: 'c', type: 'paragraph', content: [link(`/w/1/p/${id.toUpperCase()}#row-1`)] },
        { id: 'd', type: 'paragraph', content: [link('https://example.com/p/not-a-page')] },
      ],
    },
  ];
  expect(extractLinks(blocks)).toEqual([id, other]);
});

describe('extractRows', () => {
  it('reads assignee, status and due date from a database the editor itself created', () => {
    const editor = createHeadlessEditor();
    editor.commands.insertDatabase('board', {
      title: 'Tasks',
      properties: [
        { name: 'Task', type: 'title' },
        { name: 'Status', type: 'select', options: [{ id: 'todo', name: 'To do', color: 'gray' }] },
        { name: 'Assignee', type: 'member' },
        { name: 'Due', type: 'date' },
      ],
      rows: [
        { Task: 'Write docs', Status: 'To do', Assignee: [ME, 'not-a-user'], Due: '2026-12-01' },
        { Task: 'Unassigned' },
      ],
    });
    const rows = extractRows(editor.getJSON().blocks);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      databaseTitle: 'Tasks',
      title: 'Write docs',
      assignees: [ME],
      status: 'To do',
      due: '2026-12-01',
    });
    expect(rows[1]).toMatchObject({ title: 'Unassigned', assignees: [], status: null, due: null });
  });

  it('survives malformed documents', () => {
    expect(extractRows([{ id: 'a', type: 'database', attrs: { properties: 'x' } }])).toEqual([]);
  });
});
