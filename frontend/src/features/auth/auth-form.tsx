"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";

import { AuthShell } from "@/components/layout/brand";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { routes } from "@/config/routes";
import { ApiError } from "@/lib/api";

import { useSession } from "./session";

/** Only same-site paths are honoured, so `?next=` can't redirect to another origin. */
const safeNext = (next: string | null): Route =>
  next?.startsWith("/") && !next.startsWith("//") ? (next as Route) : routes.workspaces;

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const { user, signIn } = useSession();
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const isRegister = mode === "register";

  useEffect(() => {
    if (user) router.replace(next);
  }, [user, next, router]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await signIn(mode, Object.fromEntries(new FormData(event.currentTarget)));
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : "Something went wrong.");
      setPending(false);
    }
  }

  const other = isRegister ? routes.login : routes.register;
  return (
    <AuthShell>
      <form onSubmit={submit} className="grid gap-4">
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold">
            {isRegister ? "Create your account" : "Welcome back"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isRegister
              ? "Start a workspace for your team in a minute."
              : "Sign in to open your workspace."}
          </p>
        </div>
        {isRegister && (
          <div className="grid gap-1.5">
            <Label htmlFor="displayName">Name</Label>
            <Input id="displayName" name="displayName" autoComplete="name" required />
          </div>
        )}
        <div className="grid gap-1.5">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete={isRegister ? "new-password" : "current-password"}
            minLength={isRegister ? 8 : undefined}
            aria-describedby={isRegister ? "password-hint" : undefined}
            required
          />
          {isRegister && (
            <p id="password-hint" className="text-xs text-muted-foreground">
              At least 8 characters, with upper and lower case letters and a number.
            </p>
          )}
        </div>
        {error && <FormMessage>{error}</FormMessage>}
        <Button type="submit" size="lg" loading={pending}>
          {isRegister ? "Create account" : "Sign in"}
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          {isRegister ? "Already have an account? " : "New here? "}
          <Link
            className="font-medium text-primary underline-offset-4 hover:underline"
            href={`${other}?next=${encodeURIComponent(next)}` as Route}
          >
            {isRegister ? "Sign in" : "Create an account"}
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
