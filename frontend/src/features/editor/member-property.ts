import { registerDbPropertyType } from "@buffmomo/zeditor";

/**
 * "Assignee": a database property that holds workspace member ids (the package's own
 * `person` type is free text). Stored as an array so several assignees stay possible; the
 * server indexes these ids for "My work".
 */
let people = new Map<string, string>();
export const setPeople = (list: { id: string; name: string }[]) => {
  people = new Map(list.map((person) => [person.id, person.name]));
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const ids = (value: unknown): string[] =>
  (Array.isArray(value) ? value : [value]).filter(
    (id): id is string => typeof id === "string" && UUID.test(id),
  );
const names = (value: unknown) =>
  ids(value)
    .map((id) => people.get(id) ?? "Someone")
    .join(", ");

registerDbPropertyType({
  type: "member",
  label: "Assignee",
  coerce: (value) => (ids(value).length ? ids(value) : undefined),
  text: names,
  render: ({ value, set, readOnly, label }) => {
    if (readOnly) {
      const text = document.createElement("span");
      text.textContent = names(value);
      return text;
    }
    const select = document.createElement("select");
    select.className = "z-member";
    select.setAttribute("aria-label", label);
    const current = ids(value)[0] ?? "";
    for (const [id, name] of [["", "—"], ...people]) select.add(new Option(name, id));
    if (current && !people.has(current)) select.add(new Option("Someone", current));
    select.value = current;
    select.onchange = () => set(select.value ? [select.value] : undefined);
    return select;
  },
});
