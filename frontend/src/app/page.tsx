import Link from "next/link";

import { AutomationIcon, FormIcon, PageIcon, PeopleIcon } from "@/components/icons";
import { Logo } from "@/components/layout/brand";
import { buttonVariants } from "@/components/ui/button";
import { routes } from "@/config/routes";
import { siteConfig } from "@/config/site";

const FEATURES = [
  [
    PageIcon,
    "Pages and databases",
    "Write documents and keep tables, boards and calendars inside them.",
  ],
  [
    PeopleIcon,
    "Live collaboration",
    "Edit together with live cursors, comments and per-page sharing.",
  ],
  [
    FormIcon,
    "Forms and requests",
    "Collect answers with a public form and review them before they become rows.",
  ],
  [
    AutomationIcon,
    "Buttons and automations",
    "Add rows, set properties and tell people, on a press or a schedule.",
  ],
] as const;

export default function HomePage() {
  return (
    <main className="min-h-dvh bg-surface-sunken">
      <header className="mx-auto flex h-16 max-w-5xl items-center gap-2.5 px-6 font-semibold">
        <Logo />
        <span className="flex-1">{siteConfig.name}</span>
        <Link href={routes.login} className={buttonVariants({ variant: "ghost" })}>
          Sign in
        </Link>
      </header>
      <section className="mx-auto grid max-w-3xl gap-6 px-6 pt-16 pb-12 text-center sm:pt-24">
        <h1 className="bg-linear-to-br from-foreground to-primary bg-clip-text text-4xl font-bold tracking-tight text-transparent sm:text-6xl">
          {siteConfig.description}
        </h1>
        <p className="text-lg text-muted-foreground">
          Self-hosted, real-time, and yours.
        </p>
        <div className="flex justify-center gap-2">
          <Link href={routes.workspaces} className={buttonVariants({ size: "lg" })}>
            Open workspace
          </Link>
          <Link
            href={routes.register}
            className={buttonVariants({ size: "lg", variant: "outline" })}
          >
            Create account
          </Link>
        </div>
      </section>
      <ul className="mx-auto grid max-w-5xl gap-4 px-6 pb-20 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map(([Icon, title, text]) => (
          <li
            key={title}
            className="grid gap-2 rounded-2xl border bg-surface-raised p-5 shadow-raised"
          >
            <span className="grid size-10 place-items-center rounded-xl bg-selected text-selected-foreground">
              <Icon className="size-5" aria-hidden />
            </span>
            <h2 className="font-semibold">{title}</h2>
            <p className="text-sm text-muted-foreground">{text}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
