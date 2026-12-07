import { ValidationError } from '../../../shared/errors/index.js';
import {
  findDatabase,
  formFields,
  rulesFit,
  shownFields,
  toCells,
  type FormField,
} from './form.js';

const database = {
  id: 'db1',
  type: 'database',
  attrs: {
    properties: [
      { id: 'title', name: 'Request', type: 'title' },
      {
        id: 'kind',
        name: 'Kind',
        type: 'select',
        options: [{ id: 'bug', name: 'Bug', color: 'red' }],
      },
      { id: 'n', name: 'Seats', type: 'number' },
      { id: 'mail', name: 'Email', type: 'email' },
      { id: 'who', name: 'Assignee', type: 'member' },
      { id: 'f', name: 'Score', type: 'formula' },
    ],
  },
};

describe('conditional questions', () => {
  const fields = [
    { id: 'title', name: 'Name', type: 'title' },
    { id: 'kind', name: 'Kind', type: 'select', options: [{ id: 'bug', name: 'Bug' }] },
    { id: 'steps', name: 'Steps', type: 'text' },
    { id: 'severity', name: 'Severity', type: 'text' },
  ] as FormField[];
  const rules = [
    { fieldId: 'steps', when: 'kind', equals: 'bug' },
    { fieldId: 'severity', when: 'steps', equals: 'crash' },
  ];
  const ids = (values: Record<string, unknown>) =>
    shownFields(fields, rules, values).map((field) => field.id);

  it('shows a question only while its condition holds, and hides what depends on a hidden one', () => {
    expect(ids({})).toEqual(['title', 'kind']);
    expect(ids({ kind: 'bug' })).toEqual(['title', 'kind', 'steps']);
    expect(ids({ kind: 'bug', steps: 'crash' })).toEqual(['title', 'kind', 'steps', 'severity']);
    expect(ids({ steps: 'crash' })).toEqual(['title', 'kind']); // steps itself is hidden
  });

  it('ignores answers to questions that were not asked', () => {
    expect(toCells(fields, { title: 'A', steps: 'left over', severity: 'x' }, rules)).toEqual({
      title: 'A',
    });
    expect(toCells(fields, { title: 'A', kind: 'bug', steps: 'crash' }, rules)).toEqual({
      title: 'A',
      kind: 'bug',
      steps: 'crash',
    });
  });

  it('accepts only rules that look upwards and leave the title alone', () => {
    expect(rulesFit(fields, rules)).toBe(true);
    expect(rulesFit(fields, [{ fieldId: 'kind', when: 'steps', equals: 'x' }])).toBe(false);
    expect(rulesFit(fields, [{ fieldId: 'steps', when: 'gone', equals: 'x' }])).toBe(false);
    expect(rulesFit(fields, [{ fieldId: 'steps', when: 'steps', equals: 'x' }])).toBe(false);
  });
});

describe('forms', () => {
  it('finds a nested database and offers only fillable properties, without colours', () => {
    const doc = [{ id: 'c', type: 'columns', children: [database] }];
    expect(findDatabase(doc, 'db1')).toBe(database);
    expect(findDatabase(doc, 'nope')).toBeUndefined();
    expect(formFields(database).map((field) => field.id)).toEqual(['title', 'kind', 'n', 'mail']);
    expect(formFields(database)[1]?.options).toEqual([{ id: 'bug', name: 'Bug' }]);
  });

  it('turns a valid submission into cells and skips empty answers', () => {
    const fields = formFields(database);
    expect(toCells(fields, { title: 'Printer', kind: 'bug', n: 3, mail: '' })).toEqual({
      title: 'Printer',
      kind: 'bug',
      n: 3,
    });
  });

  it('rejects missing titles, unknown options, wrong types and fields that are not on the form', () => {
    const fields = formFields(database);
    const attempt = () => toCells(fields, { kind: 'x', n: '3', mail: 'nope', who: ['id'] });
    expect(attempt).toThrow(ValidationError);
    try {
      attempt();
    } catch (error) {
      const paths = (error as ValidationError).details?.map((detail) => detail.path);
      expect(paths?.toSorted()).toEqual(['kind', 'mail', 'n', 'title', 'who']);
    }
  });
});
