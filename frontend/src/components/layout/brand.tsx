import type { ReactNode } from "react";

import { CheckIcon } from "@/components/icons";
import { siteConfig } from "@/config/site";
import { cn } from "@/lib/utils";

/** The product mark: a gradient tile built from the theme's accent. */
export function Logo({ className, label }: { className?: string; label?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-lg bg-brand text-sm font-bold text-primary-foreground shadow-raised",
        className,
      )}
    >
      {label ?? siteConfig.name[0]}
    </span>
  );
}

const POINTS = [
  "Documents, wikis and databases in one place",
  "Edit together, live, with comments",
  "Forms, buttons and automations without code",
];

/**
 * Frame for the screens outside a workspace (sign in, onboarding, invitations): the
 * content card on the canvas, beside a brand panel on wide screens.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="grid min-h-dvh bg-surface-sunken lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden overflow-hidden bg-brand p-12 text-primary-foreground lg:flex lg:flex-col lg:justify-between">
        <div
          aria-hidden
          className="absolute -top-24 -right-24 size-96 rounded-full bg-white/10 blur-3xl"
        />
        <p className="flex items-center gap-2.5 text-lg font-semibold">
          <span className="grid size-9 place-items-center rounded-lg bg-white/15 font-bold backdrop-blur">
            {siteConfig.name[0]}
          </span>
          {siteConfig.name}
        </p>
        <div className="relative grid gap-6">
          <p className="max-w-md text-4xl leading-tight font-semibold tracking-tight">
            {siteConfig.description}
          </p>
          <ul className="grid gap-3 text-sm/6 opacity-90">
            {POINTS.map((point) => (
              <li key={point} className="flex items-center gap-3">
                <span className="grid size-5 place-items-center rounded-full bg-white/20">
                  <CheckIcon className="size-3" aria-hidden />
                </span>
                {point}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs opacity-70">Self-hosted. Your data stays with you.</p>
      </aside>
      <div className="grid place-items-center p-4 sm:p-8">
        <div className="grid w-full max-w-sm gap-6">
          <p className="flex items-center gap-2.5 font-semibold lg:hidden">
            <Logo />
            {siteConfig.name}
          </p>
          <div className="grid gap-5 rounded-2xl border bg-surface-raised p-6 shadow-raised sm:p-8">
            {children}
          </div>
        </div>
      </div>
    </main>
  );
}
