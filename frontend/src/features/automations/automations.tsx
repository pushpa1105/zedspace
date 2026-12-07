"use client";

import { type FormEvent, useState } from "react";

import { CloseIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { DatabaseRef } from "@/features/forms";
import { api, ApiError } from "@/lib/api";
import { generateId } from "@/lib/id";
import { refresh, useQuery } from "@/lib/query";

type Trigger =
  | { on: "button" | "row_added" }
  | { on: "property_changed"; propertyId: string }
  | { on: "schedule"; every: "hour" | "day" | "week" };
type Action =
  | { do: "add_row"; cells: Record<string, string> }
  | { do: "set_property"; propertyId: string; value: string }
  | { do: "notify"; userId: string; message: string }
  | { do: "webhook"; url: string };
type Condition = { propertyId: string; equals: string };
interface Automation {
  enabled: boolean;
  /** Signs webhook calls. Only sent to the person the automation runs as. */
  secret: string | null;
  id: string;
  databaseId: string;
  name: string;
  trigger: Trigger;
  conditions: Condition[];
  actions: Action[];
  confirm: boolean;
}
interface Run {
  id: string;
  status: "queued" | "done" | "failed";
  error: string | null;
  createdAt: string;
}
type Person = { id: string; name: string };

const listPath = (pageId: string) => `/pages/${pageId}/automations`;
const useAutomations = (pageId: string, enabled: boolean) =>
  useQuery<Automation[]>(enabled ? listPath(pageId) : null);
const control = "h-9 rounded-md border border-input bg-transparent px-2 text-sm";

const WHEN = {
  button: "A button is pressed",
  row_added: "A row is added",
  property_changed: "A property changes",
  hour: "Every hour",
  day: "Every day",
  week: "Every week",
};
type When = keyof typeof WHEN;
const whenOf = ({ trigger }: Automation): When =>
  trigger.on === "schedule" ? trigger.every : trigger.on;

/** A sentence for what an automation does, in the words of the database it is on. */
function describe(
  automation: Automation,
  database: DatabaseRef | undefined,
  people: Person[],
) {
  const prop = (id: string) => database?.properties.find((item) => item.id === id);
  const value = (id: string, option: string) =>
    prop(id)?.options?.find((item) => item.id === option)?.name ?? option;
  const where = automation.conditions
    .map(
      (item) =>
        `${prop(item.propertyId)?.name ?? "a property"} is ${value(item.propertyId, item.equals)}`,
    )
    .join(" and ");
  const actions = automation.actions.map((action) =>
    action.do === "add_row"
      ? `add the row “${action.cells.title ?? ""}”`
      : action.do === "set_property"
        ? `set ${prop(action.propertyId)?.name ?? "a property"} to ${value(action.propertyId, action.value)}`
        : action.do === "notify"
          ? `tell ${people.find((person) => person.id === action.userId)?.name ?? "someone"}`
          : `call ${URL.parse(action.url)?.host ?? "a webhook"}`,
  );
  return [
    WHEN[whenOf(automation)],
    automation.trigger.on === "property_changed" &&
      `(${prop(automation.trigger.propertyId)?.name ?? "removed"})`,
    where && `where ${where}`,
    "→",
    actions.join(", "),
  ]
    .filter(Boolean)
    .join(" ");
}

/** The page's buttons: each press is one run, sent with its own id so a retry adds nothing. */
export function PageButtons({ pageId }: { pageId: string }) {
  const { data } = useAutomations(pageId, true);
  const [result, setResult] = useState("");
  const buttons =
    data?.filter((item) => item.enabled && item.trigger.on === "button") ?? [];
  if (buttons.length === 0) return null;

  async function press(button: Automation) {
    setResult("");
    try {
      if (button.confirm) {
        const { rows } = await api<{ rows: number }>(`/automations/${button.id}/preview`);
        const scope = button.actions.some((action) => action.do === "set_property")
          ? ` It changes ${rows} ${rows === 1 ? "row" : "rows"}.`
          : "";
        if (!window.confirm(`Run “${button.name}”?${scope}`)) return;
      }
      const run = await api<Run>(`/automations/${button.id}/press`, {
        body: { runId: generateId() },
      });
      setResult(
        run.status === "done"
          ? `${button.name}: done`
          : `${button.name} failed: ${run.error}`,
      );
    } catch (failure) {
      setResult(
        failure instanceof ApiError ? failure.message : "Could not run the button.",
      );
    }
  }

  return (
    <div
      role="group"
      aria-label="Buttons"
      className="mb-4 flex flex-wrap items-center gap-2"
    >
      {buttons.map((button) => (
        <Button
          key={button.id}
          variant="outline"
          size="sm"
          onClick={() => void press(button)}
        >
          {button.name}
        </Button>
      ))}
      <output className="text-xs text-muted-foreground">{result}</output>
    </div>
  );
}

export function AutomationsDialog(props: {
  pageId: string;
  /** Read when the dialog opens: the databases currently in the page's document. */
  databases: () => DatabaseRef[];
  people: Person[];
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open={props.open} onClose={props.onClose} title="Buttons and automations">
      <Automations
        pageId={props.pageId}
        databases={props.databases()}
        people={props.people}
      />
    </Dialog>
  );
}

/** What the form holds: a new automation, or the one being edited (`id`). */
interface Draft {
  id?: string;
  name: string;
  when: When;
  /** The property a "property changes" trigger watches. */
  changed: string;
  conditions: Condition[];
  actions: Action[];
  confirm: boolean;
}
const MAX_PARTS = 5; // the API's limit for conditions and for actions
const blank: Draft = {
  name: "",
  when: "button",
  changed: "",
  conditions: [],
  actions: [{ do: "add_row", cells: { title: "" } }],
  confirm: false,
};
/** A copy of `list` with one item merged with `patch`, or removed when `patch` is null. */
const amend = <T,>(list: T[], index: number, patch: Partial<T> | null) =>
  list.flatMap((item, at) =>
    at !== index ? [item] : patch ? [{ ...item, ...patch }] : [],
  );

function Automations(props: {
  pageId: string;
  databases: DatabaseRef[];
  people: Person[];
}) {
  const { pageId, databases, people } = props;
  const { data: automations } = useAutomations(pageId, true);
  const [history, setHistory] = useState<string | null>(null);
  const [databaseId, setDatabaseId] = useState(databases[0]?.id);
  const [draft, setDraft] = useState(blank);
  const [error, setError] = useState("");
  const database = databases.find((item) => item.id === databaseId);
  const choices = database?.properties.filter((prop) => prop.options?.length) ?? [];
  const options = (id: string) => choices.find((prop) => prop.id === id)?.options ?? [];
  const firstChoice = (propertyId = choices[0]?.id ?? "") => ({
    propertyId,
    option: options(propertyId)[0]?.id ?? "",
  });
  const change = (patch: Partial<Draft>) => setDraft({ ...draft, ...patch });
  const reload = () => refresh(listPath(pageId));

  if (!database) {
    return (
      <p className="text-sm text-muted-foreground">
        Buttons and automations work on a database. Add a database to this page first
        (type /database or start from the Task board template).
      </p>
    );
  }

  const newAction = (kind: Action["do"]): Action => {
    const { propertyId, option } = firstChoice();
    if (kind === "set_property") return { do: kind, propertyId, value: option };
    if (kind === "notify") return { do: kind, userId: people[0]?.id ?? "", message: "" };
    return kind === "webhook"
      ? { do: kind, url: "" }
      : { do: kind, cells: { title: "" } };
  };
  const setAction = (index: number, action: Action | null) =>
    change({
      actions: draft.actions.flatMap((item, at) =>
        at !== index ? [item] : action ? [action] : [],
      ),
    });

  function edit(item: Automation) {
    setDatabaseId(item.databaseId);
    setError("");
    setDraft({
      id: item.id,
      name: item.name,
      when: whenOf(item),
      changed: item.trigger.on === "property_changed" ? item.trigger.propertyId : "",
      conditions: item.conditions,
      actions: item.actions,
      confirm: item.confirm,
    });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { id, name, when, conditions, actions } = draft;
    const trigger: Trigger =
      when === "hour" || when === "day" || when === "week"
        ? { on: "schedule", every: when }
        : when === "property_changed"
          ? { on: when, propertyId: draft.changed || database!.properties[0]!.id }
          : { on: when };
    const body = { name, trigger, conditions, actions, confirm: draft.confirm };
    try {
      await (id
        ? api(`/automations/${id}`, { method: "PATCH", body })
        : api(listPath(pageId), { body: { ...body, databaseId } }));
      setDraft(blank);
      setError("");
      await reload();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Could not save it.");
    }
  }

  return (
    <>
      <ul aria-label="Automations" className="grid gap-3">
        {automations?.map((item) => (
          <li key={item.id} className="grid gap-1 text-sm">
            <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
              <span className="min-w-40 flex-1">
                <span className="font-medium">{item.name}</span>
                {!item.enabled && (
                  <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                    Paused
                  </span>
                )}
                <span className="block text-muted-foreground">
                  {describe(
                    item,
                    databases.find((db) => db.id === item.databaseId),
                    people,
                  )}
                </span>
              </span>
              <Button variant="ghost" size="sm" onClick={() => edit(item)}>
                Edit<span className="sr-only"> {item.name}</span>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  void api(`/automations/${item.id}`, {
                    method: "PATCH",
                    body: { enabled: !item.enabled },
                  }).then(reload)
                }
              >
                {item.enabled ? "Pause" : "Resume"}
                <span className="sr-only"> {item.name}</span>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-expanded={history === item.id}
                onClick={() => setHistory(history === item.id ? null : item.id)}
              >
                History<span className="sr-only"> of {item.name}</span>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-danger"
                onClick={() =>
                  void api(`/automations/${item.id}`, { method: "DELETE" }).then(reload)
                }
              >
                Delete<span className="sr-only"> {item.name}</span>
              </Button>
            </div>
            {item.secret && (
              <p className="text-xs text-muted-foreground">
                Webhook calls are signed (header X-Zedspace-Signature) with this secret:{" "}
                <code className="break-all select-all">{item.secret}</code>
              </p>
            )}
            {history === item.id && <History automationId={item.id} />}
          </li>
        ))}
      </ul>
      <form className="grid gap-2 border-t pt-4" onSubmit={(event) => void save(event)}>
        <h3 className="text-sm font-medium">
          {draft.id ? "Edit" : "New button or automation"}
        </h3>
        <Input
          aria-label="Name"
          placeholder="Name"
          required
          maxLength={200}
          value={draft.name}
          onChange={(event) => change({ name: event.target.value })}
        />
        <div className="flex flex-wrap items-center gap-2 text-sm">
          When
          <select
            aria-label="When"
            className={control}
            value={draft.when}
            onChange={(event) => change({ when: event.target.value as When })}
          >
            {Object.entries(WHEN).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          {draft.when === "property_changed" && (
            <select
              aria-label="Property that changes"
              className={control}
              value={draft.changed}
              onChange={(event) => change({ changed: event.target.value })}
            >
              {database.properties.map((prop) => (
                <option key={prop.id} value={prop.id}>
                  {prop.name}
                </option>
              ))}
            </select>
          )}
          {databases.length > 1 && !draft.id && (
            <>
              in
              <select
                aria-label="Database"
                className={control}
                value={databaseId}
                onChange={(event) => {
                  setDatabaseId(event.target.value);
                  setDraft({ ...blank, name: draft.name });
                }}
              >
                {databases.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title || "Untitled database"}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
        {draft.conditions.map((condition, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2 text-sm">
            {index === 0 ? "Only for rows where" : "and"}
            <select
              aria-label="Condition property"
              className={control}
              value={condition.propertyId}
              onChange={(event) => {
                const { propertyId, option } = firstChoice(event.target.value);
                change({
                  conditions: amend(draft.conditions, index, {
                    propertyId,
                    equals: option,
                  }),
                });
              }}
            >
              {choices.map((prop) => (
                <option key={prop.id} value={prop.id}>
                  {prop.name}
                </option>
              ))}
            </select>
            is
            <select
              aria-label="Condition value"
              className={control}
              value={condition.equals}
              onChange={(event) =>
                change({
                  conditions: amend(draft.conditions, index, {
                    equals: event.target.value,
                  }),
                })
              }
            >
              {options(condition.propertyId).map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Remove condition"
              onClick={() => change({ conditions: amend(draft.conditions, index, null) })}
            >
              <CloseIcon />
            </Button>
          </div>
        ))}
        {draft.actions.map((action, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2 text-sm">
            {index === 0 ? "Do" : "then"}
            <select
              aria-label="Action"
              className={control}
              value={action.do}
              onChange={(event) =>
                setAction(index, newAction(event.target.value as Action["do"]))
              }
            >
              <option value="add_row">Add a row</option>
              {choices.length > 0 && <option value="set_property">Set a property</option>}
              {people.length > 0 && <option value="notify">Tell someone</option>}
              <option value="webhook">Call a webhook</option>
            </select>
            {action.do === "add_row" && (
              <Input
                aria-label="Title of the new row"
                placeholder="Title of the new row"
                required
                className="min-w-40 flex-1"
                value={String(action.cells.title ?? "")}
                onChange={(event) =>
                  setAction(index, {
                    ...action,
                    cells: { ...action.cells, title: event.target.value },
                  })
                }
              />
            )}
            {action.do === "set_property" && (
              <>
                <select
                  aria-label="Property to set"
                  className={control}
                  value={action.propertyId}
                  onChange={(event) => {
                    const { propertyId, option } = firstChoice(event.target.value);
                    setAction(index, { ...action, propertyId, value: option });
                  }}
                >
                  {choices.map((prop) => (
                    <option key={prop.id} value={prop.id}>
                      {prop.name}
                    </option>
                  ))}
                </select>
                to
                <select
                  aria-label="New value"
                  className={control}
                  value={action.value}
                  onChange={(event) =>
                    setAction(index, { ...action, value: event.target.value })
                  }
                >
                  {options(action.propertyId).map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name}
                    </option>
                  ))}
                </select>
              </>
            )}
            {action.do === "notify" && (
              <>
                <select
                  aria-label="Person to tell"
                  className={control}
                  value={action.userId}
                  onChange={(event) =>
                    setAction(index, { ...action, userId: event.target.value })
                  }
                >
                  {people.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </select>
                <Input
                  aria-label="Message"
                  placeholder="Message"
                  required
                  maxLength={500}
                  className="min-w-40 flex-1"
                  value={action.message}
                  onChange={(event) =>
                    setAction(index, { ...action, message: event.target.value })
                  }
                />
              </>
            )}
            {action.do === "webhook" && (
              <Input
                type="url"
                aria-label="Webhook address"
                placeholder="https://…"
                required
                className="min-w-40 flex-1"
                value={action.url}
                onChange={(event) =>
                  setAction(index, { ...action, url: event.target.value })
                }
              />
            )}
            {draft.actions.length > 1 && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Remove action"
                onClick={() => setAction(index, null)}
              >
                <CloseIcon />
              </Button>
            )}
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          {choices.length > 0 && draft.conditions.length < MAX_PARTS && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const { propertyId, option } = firstChoice();
                change({
                  conditions: [...draft.conditions, { propertyId, equals: option }],
                });
              }}
            >
              Add a condition
            </Button>
          )}
          {draft.actions.length < MAX_PARTS && (
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                change({ actions: [...draft.actions, newAction("add_row")] })
              }
            >
              Add another action
            </Button>
          )}
        </div>
        {draft.when === "button" && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.confirm}
              onChange={(event) => change({ confirm: event.target.checked })}
            />
            Ask before running
          </label>
        )}
        <p className="text-xs text-muted-foreground">
          It runs with your access to this page, whoever sets it off, and stops working if
          you can no longer edit the page. Changes made by people are noticed within a few
          seconds; what an automation changes never sets off another one. Webhooks go only
          to hosts the server&apos;s operator has allowed.
        </p>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <Button type="submit">{draft.id ? "Save" : "Create"}</Button>
          {draft.id && (
            <Button variant="ghost" onClick={() => setDraft(blank)}>
              Cancel
            </Button>
          )}
        </div>
      </form>
    </>
  );
}

function History({ automationId }: { automationId: string }) {
  const { data: runs } = useQuery<Run[]>(`/automations/${automationId}/runs`);
  if (!runs) return null;
  if (runs.length === 0)
    return <p className="text-xs text-muted-foreground">No runs yet.</p>;
  return (
    <ul aria-label="Run history" className="grid gap-0.5 text-xs text-muted-foreground">
      {runs.map((run) => (
        <li key={run.id} className={run.status === "failed" ? "text-danger" : undefined}>
          {new Date(run.createdAt).toLocaleString()} · {run.status}
          {run.error && `: ${run.error}`}
        </li>
      ))}
    </ul>
  );
}
