"use client";

import { useParams } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { siteConfig } from "@/config/site";
import { useSession } from "@/features/auth";
import { api, ApiError } from "@/lib/api";
import { generateId } from "@/lib/id";

interface Field {
  id: string;
  name: string;
  type: string;
  options?: { id: string; name: string }[];
}
interface Rule {
  fieldId: string;
  when: string;
  equals: string;
}
interface PublicForm {
  title: string;
  fields: Field[];
  rules: Rule[];
}

/** What the visitor typed, in the shapes the API expects. */
function read(element: HTMLFormElement, fields: Field[]) {
  const data = new FormData(element);
  const values: Record<string, unknown> = {};
  for (const field of fields) {
    const raw = data.get(field.id);
    // A question that is not on screen (its condition does not hold) is not sent.
    if (!element.elements.namedItem(field.id)) continue;
    if (field.type === "checkbox") values[field.id] = raw === "on";
    else if (field.type === "multi_select") values[field.id] = data.getAll(field.id);
    else if (field.type === "number") values[field.id] = raw === "" ? "" : Number(raw);
    else values[field.id] = raw;
  }
  return values;
}

/**
 * The questions to ask, given the answers so far (the API applies the same rule and
 * ignores answers to questions it would not have asked). A question whose condition
 * depends on a hidden question is hidden too.
 */
export function shownFields(
  fields: Field[],
  rules: Rule[],
  values: Record<string, unknown>,
) {
  const shown = new Set<string>();
  for (const field of fields) {
    const holds = (rule: Rule) =>
      shown.has(rule.when) &&
      [values[rule.when]].flat().map(String).includes(rule.equals);
    if (rules.filter((rule) => rule.fieldId === field.id).every(holds))
      shown.add(field.id);
  }
  return fields.filter((field) => shown.has(field.id));
}

const INPUT_TYPES: Record<string, string> = {
  number: "number",
  date: "date",
  email: "email",
  url: "url",
};
const control = "h-9 rounded-md border border-input bg-transparent px-2 text-sm";

/** A form anyone with the link can fill in; each submission adds one row to a database. */
export function PublicForm() {
  const { token } = useParams<{ token: string }>();
  // Signed-in people send their answer under their name, so they hear what became of it.
  const { user } = useSession();
  const [form, setForm] = useState<PublicForm | null>(null);
  const [state, setState] = useState<"open" | "closed" | "sending" | "sent">("open");
  const [errors, setErrors] = useState<Record<string, string>>({});
  // The answers so far, kept only to decide which conditional questions to show.
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  // One id per filled-in form: a retried request cannot add a second row.
  const [submissionId, setSubmissionId] = useState(generateId);

  useEffect(() => {
    api<PublicForm>(`/public/forms/${token}`).then(setForm, () => setState("closed"));
  }, [token]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    const values = read(event.currentTarget, form.fields);
    setState("sending");
    setErrors({});
    try {
      await api(user ? `/forms/token/${token}` : `/public/forms/${token}`, {
        body: { submissionId, values },
      });
      setState("sent");
    } catch (failure) {
      const problems = failure instanceof ApiError ? failure.errors : [];
      setErrors(
        problems.length
          ? Object.fromEntries(problems.map((item) => [item.path ?? "", item.message]))
          : { "": "Could not send your answer. Please try again." },
      );
      setState(failure instanceof ApiError && failure.status === 404 ? "closed" : "open");
    }
  }

  return (
    <main className="grid min-h-dvh place-items-start justify-center bg-surface-sunken p-4 pt-[8vh]">
      <div className="grid w-full max-w-lg gap-5 rounded-xl border bg-surface-raised p-6 shadow-raised">
        {state === "closed" ? (
          <p role="alert">This form does not exist or is no longer open.</p>
        ) : state === "sent" ? (
          <>
            <h1 className="text-xl font-semibold">Thank you</h1>
            <p role="status" className="text-muted-foreground">
              Your answer was received.
            </p>
            <Button
              variant="outline"
              className="justify-self-start"
              onClick={() => {
                setSubmissionId(generateId());
                setState("open");
              }}
            >
              Send another answer
            </Button>
          </>
        ) : form ? (
          <form
            className="grid gap-4"
            onSubmit={(event) => void submit(event)}
            onChange={(event) => setAnswers(read(event.currentTarget, form.fields))}
            noValidate
          >
            <h1 className="text-xl font-semibold">{form.title}</h1>
            {shownFields(form.fields, form.rules, answers).map((field) => {
              const id = `field-${field.id}`;
              const error = errors[field.id];
              const described = error ? `${id}-error` : undefined;
              return (
                <div key={field.id} className="grid gap-1.5">
                  {field.type === "checkbox" ? (
                    <label className="flex items-center gap-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        name={field.id}
                        className="size-4 accent-primary"
                      />
                      {field.name}
                    </label>
                  ) : field.type === "multi_select" ? (
                    <fieldset className="grid gap-1.5">
                      <legend className="mb-1.5 text-sm font-medium">{field.name}</legend>
                      {field.options?.map((option) => (
                        <label
                          key={option.id}
                          className="flex items-center gap-2 text-sm"
                        >
                          <input
                            type="checkbox"
                            name={field.id}
                            value={option.id}
                            className="size-4 accent-primary"
                          />
                          {option.name}
                        </label>
                      ))}
                    </fieldset>
                  ) : (
                    <>
                      <label htmlFor={id} className="text-sm font-medium">
                        {field.name}
                        {field.type === "title" && <span aria-hidden> *</span>}
                      </label>
                      {field.type === "select" ? (
                        <select
                          id={id}
                          name={field.id}
                          className={control}
                          aria-describedby={described}
                        >
                          <option value="">—</option>
                          {field.options?.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Input
                          id={id}
                          name={field.id}
                          type={INPUT_TYPES[field.type] ?? "text"}
                          step={field.type === "number" ? "any" : undefined}
                          maxLength={2000}
                          required={field.type === "title"}
                          aria-invalid={!!error}
                          aria-describedby={described}
                        />
                      )}
                    </>
                  )}
                  {error && (
                    <p id={`${id}-error`} role="alert" className="text-xs text-danger">
                      {error}
                    </p>
                  )}
                </div>
              );
            })}
            {errors[""] && (
              <p role="alert" className="text-sm text-danger">
                {errors[""]}
              </p>
            )}
            <Button
              type="submit"
              disabled={state === "sending"}
              className="justify-self-start"
            >
              {state === "sending" ? "Sending…" : "Submit"}
            </Button>
          </form>
        ) : null}
        <p className="text-xs text-muted-foreground">Powered by {siteConfig.name}</p>
      </div>
    </main>
  );
}
