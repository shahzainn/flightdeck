"use client";

import * as React from "react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, Loader2, Plane } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/primitives";
import { ThemeToggle } from "@/components/theme";
import { loginAction, type LoginState } from "@/app/actions/auth";

const DEMO_ACCOUNTS = [
  { email: "owner@wycombeair.co.uk", name: "James Corrigan", role: "Owner" },
  { email: "admin@wycombeair.co.uk", name: "Ellie Marsden", role: "Admin" },
  { email: "mike@wycombeair.co.uk", name: "Mike Hollis", role: "Instructor" },
  { email: "alex@example.com", name: "Alex Nwoye", role: "Student" },
  {
    email: "engineering@wycombeair.co.uk",
    name: "Dave Pritchard",
    role: "Engineer",
  },
];

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="lg" className="w-full" disabled={pending}>
      {pending ? (
        <>
          <Loader2 className="animate-spin" />
          Signing in…
        </>
      ) : (
        "Sign in"
      )}
    </Button>
  );
}

export function LoginForm() {
  const [state, formAction] = useActionState<LoginState, FormData>(
    loginAction,
    { error: null },
  );
  const [email, setEmail] = React.useState("owner@wycombeair.co.uk");
  const [password, setPassword] = React.useState("demo1234");

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--surface)]">
      <header className="flex items-center justify-between px-5 py-4">
        <div className="flex items-center gap-2">
          <div className="flex size-6 items-center justify-center rounded bg-[var(--accent)]">
            <Plane className="size-3.5 text-white" strokeWidth={2.5} />
          </div>
          <span className="text-sm font-semibold tracking-tight">
            Flightdeck
          </span>
        </div>
        <ThemeToggle />
      </header>

      <main className="flex flex-1 items-center justify-center px-5 pb-16">
        <div className="w-full max-w-[352px]">
          <div className="mb-6 text-center">
            <h1 className="text-lg font-semibold tracking-tight">
              Sign in to Flightdeck
            </h1>
            <p className="mt-1 text-sm text-[var(--muted-foreground)]">
              Wycombe Air Centre · EGTB
            </p>
          </div>

          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-5">
            <form action={formAction} className="space-y-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="email">Email address</Label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-9"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-9"
                />
              </div>

              {state.error ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md bg-[var(--danger-subtle)] px-2.5 py-2 text-xs text-[var(--danger)]"
                >
                  <AlertCircle className="mt-px size-3.5 shrink-0" />
                  <span>{state.error}</span>
                </div>
              ) : null}

              <SubmitButton />
            </form>
          </div>

          <div className="mt-5">
            <p className="mb-2 text-center text-2xs tracking-wide text-[var(--muted-foreground)] uppercase">
              Demo accounts · password demo1234
            </p>
            <div className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface-raised)]">
              {DEMO_ACCOUNTS.map((account, index) => (
                <button
                  key={account.email}
                  type="button"
                  onClick={() => {
                    setEmail(account.email);
                    setPassword("demo1234");
                  }}
                  className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors hover:bg-[var(--muted)] ${
                    index > 0 ? "border-t border-[var(--border)]" : ""
                  }`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium">
                      {account.name}
                    </p>
                    <p className="truncate text-2xs text-[var(--muted-foreground)]">
                      {account.email}
                    </p>
                  </div>
                  <span className="shrink-0 text-2xs text-[var(--muted-foreground)]">
                    {account.role}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
