"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CalendarDays,
  ChevronDown,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Plane,
  Search,
  Settings,
  Users,
  Wrench,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/primitives";
import { ThemeToggle } from "@/components/theme";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown";
import { logoutAction } from "@/app/actions/auth";
import type { Role } from "@/db/schema";

type NavItem = {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: Role[];
};

const ALL: Role[] = ["OWNER", "ADMIN", "INSTRUCTOR", "STUDENT", "MECHANIC"];
const STAFF: Role[] = ["OWNER", "ADMIN"];

const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, roles: ALL },
  { href: "/schedule", label: "Schedule", icon: CalendarDays, roles: ALL },
  { href: "/schedule/search", label: "Find a slot", icon: Search, roles: ALL },
  {
    href: "/aircraft",
    label: "Aircraft",
    icon: Plane,
    roles: ALL,
  },
  {
    href: "/students",
    label: "Students",
    icon: Users,
    roles: ["OWNER", "ADMIN", "INSTRUCTOR"],
  },
  {
    href: "/instructors",
    label: "Instructors",
    icon: Wrench,
    roles: ["OWNER", "ADMIN", "INSTRUCTOR"],
  },
  {
    href: "/invoices",
    label: "Invoices",
    icon: FileText,
    roles: ["OWNER", "ADMIN", "STUDENT"],
  },
  { href: "/settings", label: "Settings", icon: Settings, roles: STAFF },
];

const ROLE_LABEL: Record<Role, string> = {
  OWNER: "Owner",
  ADMIN: "Administrator",
  INSTRUCTOR: "Instructor",
  STUDENT: "Student",
  MECHANIC: "Engineer",
};

export function AppShell({
  user,
  schoolName,
  children,
}: {
  user: { id: string; firstName: string; lastName: string; email: string; role: Role };
  schoolName: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  // Instructors get a wrench in the nav for aircraft; engineers live there.
  const items = NAV.filter((item) => item.roles.includes(user.role)).map(
    (item) =>
      item.href === "/instructors" && user.role === "INSTRUCTOR"
        ? { ...item, label: "My availability" }
        : item,
  );

  const isActive = (href: string) =>
    href === "/schedule"
      ? pathname === "/schedule"
      : pathname === href || pathname.startsWith(`${href}/`);

  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const nav = (
    <nav className="flex flex-col gap-0.5">
      {items.map((item) => {
        const Icon = item.icon;
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm font-medium transition-colors",
              active
                ? "bg-[var(--muted)] text-[var(--foreground)]"
                : "text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)]",
            )}
          >
            <Icon
              className={cn(
                "size-4 shrink-0",
                active ? "text-[var(--accent)]" : "",
              )}
            />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );

  const accountMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="flex w-full items-center gap-2 rounded-md p-1.5 text-left transition-colors hover:bg-[var(--muted)]">
          <Avatar name={`${user.firstName} ${user.lastName}`} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-xs font-medium">
              {user.firstName} {user.lastName}
            </span>
            <span className="block truncate text-2xs text-[var(--muted-foreground)]">
              {ROLE_LABEL[user.role]}
            </span>
          </span>
          <ChevronDown className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuLabel>
          <span className="block truncate">{user.email}</span>
          <span className="mt-0.5 block text-2xs font-normal text-[var(--muted-foreground)]">
            {ROLE_LABEL[user.role]} · {schoolName}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {user.role === "STUDENT" ? (
          <DropdownMenuItem asChild>
            <Link href={`/students/${user.id}`}>
              <Users />
              My training record
            </Link>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem asChild>
          <form action={logoutAction} className="w-full">
            <button type="submit" className="flex w-full items-center gap-2">
              <LogOut />
              Sign out
            </button>
          </form>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="flex min-h-dvh bg-[var(--surface)]">
      {/* ------------------------------ Desktop ---------------------------- */}
      <aside className="hidden w-56 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface)] lg:flex">
        <div className="flex h-12 items-center gap-2 border-b border-[var(--border)] px-4">
          <div className="flex size-5 items-center justify-center rounded bg-[var(--accent)]">
            <Plane className="size-3 text-white" strokeWidth={2.5} />
          </div>
          <span className="truncate text-sm font-semibold tracking-tight">
            Flightdeck
          </span>
        </div>

        <div className="flex-1 overflow-y-auto scrollbar-thin p-2">{nav}</div>

        <div className="border-t border-[var(--border)] p-2">
          <div className="mb-2 flex justify-center">
            <ThemeToggle className="w-full justify-center" />
          </div>
          {accountMenu}
        </div>
      </aside>

      {/* ------------------------------- Mobile ---------------------------- */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/40 animate-fade-in"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col border-r border-[var(--border)] bg-[var(--surface-raised)] animate-slide-up">
            <div className="flex h-12 items-center justify-between border-b border-[var(--border)] px-3">
              <div className="flex items-center gap-2">
                <div className="flex size-5 items-center justify-center rounded bg-[var(--accent)]">
                  <Plane className="size-3 text-white" strokeWidth={2.5} />
                </div>
                <span className="text-sm font-semibold">Flightdeck</span>
              </div>
              <button
                onClick={() => setMobileOpen(false)}
                aria-label="Close menu"
                className="rounded-md p-1 text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2">{nav}</div>
            <div className="border-t border-[var(--border)] p-2">
              <div className="mb-2 flex justify-center">
                <ThemeToggle className="w-full justify-center" />
              </div>
              {accountMenu}
            </div>
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-12 items-center gap-2 border-b border-[var(--border)] bg-[var(--background)]/85 px-3 backdrop-blur-sm lg:hidden">
          <button
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
            className="rounded-md p-1.5 text-[var(--muted-foreground)] hover:bg-[var(--muted)]"
          >
            <Menu className="size-4" />
          </button>
          <div className="flex items-center gap-2">
            <div className="flex size-5 items-center justify-center rounded bg-[var(--accent)]">
              <Plane className="size-3 text-white" strokeWidth={2.5} />
            </div>
            <span className="text-sm font-semibold tracking-tight">
              Flightdeck
            </span>
          </div>
          <div className="ml-auto">
            <Avatar
              name={`${user.firstName} ${user.lastName}`}
              size="sm"
            />
          </div>
        </header>

        <main className="min-w-0 flex-1 bg-[var(--background)]">{children}</main>
      </div>
    </div>
  );
}

/** Consistent page header used across every route. */
export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 border-b border-[var(--border)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6",
        className,
      )}
    >
      <div className="min-w-0">
        <h1 className="text-base font-semibold tracking-tight">{title}</h1>
        {description ? (
          <div className="mt-0.5 text-xs text-[var(--muted-foreground)]">
            {description}
          </div>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {actions}
        </div>
      ) : null}
    </div>
  );
}
