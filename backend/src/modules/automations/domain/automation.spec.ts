import { fires, matches, nextRun, sign, webhookAllowed } from './automation.js';

describe('automation rules', () => {
  const change = { added: false, changed: ['status'], cells: { status: 'done', tags: ['a', 'b'] } };

  it('matches conditions against single and multiple values', () => {
    expect(matches([], {})).toBe(true);
    expect(matches([{ propertyId: 'status', equals: 'done' }], change.cells)).toBe(true);
    expect(matches([{ propertyId: 'tags', equals: 'b' }], change.cells)).toBe(true);
    expect(matches([{ propertyId: 'status', equals: 'todo' }], change.cells)).toBe(false);
    expect(matches([{ propertyId: 'missing', equals: 'x' }], change.cells)).toBe(false);
  });

  it('fires on the right kind of change only', () => {
    const changed = { on: 'property_changed', propertyId: 'status' } as const;
    expect(fires({ trigger: changed, conditions: [] }, change)).toBe(true);
    expect(fires({ trigger: { ...changed, propertyId: 'due' }, conditions: [] }, change)).toBe(
      false,
    );
    expect(fires({ trigger: changed, conditions: [] }, { ...change, added: true })).toBe(false);
    expect(fires({ trigger: { on: 'row_added' }, conditions: [] }, change)).toBe(false);
    expect(
      fires({ trigger: { on: 'row_added' }, conditions: [] }, { ...change, added: true }),
    ).toBe(true);
    expect(fires({ trigger: { on: 'button' }, conditions: [] }, change)).toBe(false);
    const never = [{ propertyId: 'status', equals: 'todo' }];
    expect(fires({ trigger: changed, conditions: never }, change)).toBe(false);
  });

  it('allows webhooks only to listed hosts over http(s)', () => {
    const hosts = ['hooks.example.com'];
    expect(webhookAllowed('https://hooks.example.com/a?b=1', hosts)).toBe(true);
    expect(webhookAllowed('https://hooks.example.com.evil.test/', hosts)).toBe(false);
    expect(webhookAllowed('https://evil.test/@hooks.example.com', hosts)).toBe(false);
    expect(webhookAllowed('ftp://hooks.example.com/', hosts)).toBe(false);
    expect(webhookAllowed('http://127.0.0.1/', hosts)).toBe(false);
    expect(webhookAllowed('not a url', hosts)).toBe(false);
    expect(webhookAllowed('https://hooks.example.com/', [])).toBe(false);
  });

  it('signs the timestamp together with the body', () => {
    const signature = sign('secret', '2026-01-01T00:00:00.000Z', '{}');
    expect(signature).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(sign('secret', '2026-01-02T00:00:00.000Z', '{}')).not.toBe(signature);
    expect(sign('other', '2026-01-01T00:00:00.000Z', '{}')).not.toBe(signature);
  });

  it('keeps the rhythm of a schedule and skips missed runs', () => {
    const due = new Date('2026-01-01T09:00:00Z');
    expect(nextRun(due, 'day', new Date('2026-01-01T09:00:30Z')).toISOString()).toBe(
      '2026-01-02T09:00:00.000Z',
    );
    expect(nextRun(due, 'day', new Date('2026-01-04T12:00:00Z')).toISOString()).toBe(
      '2026-01-05T09:00:00.000Z',
    );
  });
});
