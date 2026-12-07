"use client";

import { type FormEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { routes } from "@/config/routes";
import { api, ApiError } from "@/lib/api";
import { refresh, useQuery } from "@/lib/query";

interface Form {
  id: string;
  databaseId: string;
  token: string;
  title: string;
  triage: boolean;
  rules: Rule[];
}
interface Rule {
  fieldId: string;
  when: string;
  equals: string;
}
const YES_NO = [
  { id: "true", name: "Yes" },
  { id: "false", name: "No" },
];
const control = "h-9 rounded-md border border-input bg-transparent px-2 text-sm";

export interface DatabaseRef {
  id: string;
  title: string;
  properties: {
    id: string;
    name: string;
    type: string;
    options?: { id: string; name: string }[];
  }[];
  rows: { id: string; title: string }[];
}

/** Public forms of a page: each one adds rows to one of the page's databases. */
export function FormsDialog(props: {
  pageId: string;
  /** Read when the dialog opens: the databases currently in the page's document. */
  databases: () => DatabaseRef[];
  open: boolean;
  onClose: () => void;
}) {
  return (
    <Dialog open={props.open} onClose={props.onClose} title="Forms">
      <Forms pageId={props.pageId} databases={props.databases()} />
    </Dialog>
  );
}

function Forms({ pageId, databases }: { pageId: string; databases: DatabaseRef[] }) {
  const path = `/pages/${pageId}/forms`;
  const { data: forms } = useQuery<Form[]>(path);
  const [copied, setCopied] = useState<string | null>(null);
  const [databaseId, setDatabaseId] = useState(databases[0]?.id ?? "");
  const [rules, setRules] = useState<Rule[]>([]);
  const [error, setError] = useState("");
  const properties = databases.find((item) => item.id === databaseId)?.properties ?? [];
  // A condition looks at a question with fixed answers: a choice, or a checkbox.
  const answersOf = (id: string) => {
    const property = properties.find((item) => item.id === id);
    return property?.type === "checkbox" ? YES_NO : (property?.options ?? []);
  };
  const deciding = properties.filter((item) => answersOf(item.id).length > 0);
  const setRule = (index: number, patch: Partial<Rule> | null) =>
    setRules(
      rules.flatMap((rule, at) =>
        at !== index ? [rule] : patch ? [{ ...rule, ...patch }] : [],
      ),
    );
  const link = (form: Form) => `${location.origin}${routes.form(form.token)}`;

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const target = event.currentTarget;
    const data = new FormData(target);
    try {
      await api(path, {
        body: {
          databaseId,
          title: data.get("title"),
          triage: data.get("triage") === "on",
          rules,
        },
      });
      target.reset();
      setRules([]);
      setError("");
      await refresh(path);
    } catch (failure) {
      setError(
        failure instanceof ApiError ? failure.message : "Could not create the form.",
      );
    }
  }

  if (databases.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        A form adds rows to a database. Add a database to this page first (type /database
        or start from the Task board template).
      </p>
    );
  }
  return (
    <>
      <p className="text-sm text-muted-foreground">
        Anyone with a form’s link can add a row, without an account. They cannot see the
        page.
      </p>
      <ul className="grid gap-3">
        {forms?.map((form) => (
          <li key={form.id} className="grid gap-1.5">
            <span className="text-sm font-medium">
              {form.title}
              <span className="font-normal text-muted-foreground">
                {" → "}
                {databases.find((item) => item.id === form.databaseId)?.title ??
                  "a database that was removed"}
                {form.triage && " · reviewed first"}
                {form.rules.length > 0 &&
                  ` · ${form.rules.length} conditional ${form.rules.length === 1 ? "question" : "questions"}`}
              </span>
            </span>
            <div className="flex gap-2">
              <Input readOnly aria-label={`Link to ${form.title}`} value={link(form)} />
              <Button
                variant="outline"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(link(form))
                    .then(() => setCopied(form.id))
                }
              >
                {copied === form.id ? "Copied" : "Copy"}
              </Button>
              <Button
                variant="ghost"
                className="text-danger"
                onClick={() =>
                  void api(`/forms/${form.id}`, { method: "DELETE" }).then(() =>
                    refresh(path),
                  )
                }
              >
                Close<span className="sr-only"> form {form.title}</span>
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <form className="grid gap-2 border-t pt-4" onSubmit={(event) => void create(event)}>
        <h3 className="text-sm font-medium">New form</h3>
        <div className="flex flex-wrap gap-2">
          <Input
            name="title"
            aria-label="Form title"
            placeholder="Form title"
            required
            maxLength={200}
            className="min-w-40 flex-1"
          />
          <select
            aria-label="Adds rows to"
            className={control}
            value={databaseId}
            onChange={(event) => {
              setDatabaseId(event.target.value);
              setRules([]);
            }}
          >
            {databases.map((database) => (
              <option key={database.id} value={database.id}>
                {database.title || "Untitled database"}
              </option>
            ))}
          </select>
          <Button type="submit">Create form</Button>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="triage" />
          Review answers before they become rows
        </label>
        {rules.map((rule, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2 text-sm">
            Ask
            <select
              aria-label="Conditional question"
              className={control}
              value={rule.fieldId}
              onChange={(event) => setRule(index, { fieldId: event.target.value })}
            >
              {properties
                .filter((item) => item.type !== "title")
                .map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
            </select>
            only when
            <select
              aria-label="Depends on"
              className={control}
              value={rule.when}
              onChange={(event) =>
                setRule(index, {
                  when: event.target.value,
                  equals: answersOf(event.target.value)[0]?.id ?? "",
                })
              }
            >
              {deciding.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            is
            <select
              aria-label="Answer"
              className={control}
              value={rule.equals}
              onChange={(event) => setRule(index, { equals: event.target.value })}
            >
              {answersOf(rule.when).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <Button variant="ghost" size="sm" onClick={() => setRule(index, null)}>
              Remove<span className="sr-only"> condition</span>
            </Button>
          </div>
        ))}
        {deciding.length > 0 && properties.length > 1 && (
          <Button
            variant="outline"
            size="sm"
            className="justify-self-start"
            onClick={() => {
              const when = deciding[0]!;
              const question = properties.find(
                (item) => item.type !== "title" && item.id !== when.id,
              );
              if (!question) return;
              const equals = answersOf(when.id)[0]!.id;
              setRules([...rules, { fieldId: question.id, when: when.id, equals }]);
            }}
          >
            Add a conditional question
          </Button>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </form>
    </>
  );
}
