"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Search } from "lucide-react";
import {
  Avatar,
  Badge,
  Card,
  EmptyState,
  Input,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from "@/components/ui/primitives";
import { formatMoney } from "@/lib/utils";

export type StudentRow = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  licenceType: string | null;
  soloCleared: boolean;
  medicalExpiry: string | null;
  medicalExpiringSoon: boolean;
  totalHours: number;
  soloHours: number;
  lessons: number;
  upcoming: number;
  progressDone: number;
  progressTotal: number;
  owed: number;
};

export function StudentDirectory({
  students,
  currency,
  todayISO,
}: {
  students: StudentRow[];
  currency: string;
  todayISO: string;
}) {
  const [query, setQuery] = React.useState("");

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.licenceType?.toLowerCase().includes(q),
    );
  }, [students, query]);

  return (
    <Card>
      <div className="border-b border-[var(--border)] p-3">
        <div className="relative max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-[var(--muted-foreground)]" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search students…"
            className="pl-8"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No matches" description="Try a different search." />
      ) : (
        <>
          {/* Table on wide screens */}
          <div className="hidden md:block">
            <Table>
              <THead>
                <TR className="hover:bg-transparent">
                  <TH>Student</TH>
                  <TH>Licence</TH>
                  <TH className="text-right">Hours</TH>
                  <TH className="text-right">Lessons</TH>
                  <TH>Progress</TH>
                  <TH className="text-right">Balance</TH>
                  <TH />
                </TR>
              </THead>
              <TBody>
                {filtered.map((s) => (
                  <TR key={s.id}>
                    <TD>
                      <Link
                        href={`/students/${s.id}`}
                        className="flex items-center gap-2.5"
                      >
                        <Avatar name={s.name} size="sm" />
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-medium">
                            {s.name}
                          </span>
                          <span className="block truncate text-2xs text-[var(--muted-foreground)]">
                            {s.email}
                          </span>
                        </span>
                      </Link>
                    </TD>
                    <TD>
                      <div className="flex flex-wrap items-center gap-1">
                        <Badge variant="outline">
                          {s.licenceType ?? "—"}
                        </Badge>
                        {s.soloCleared ? (
                          <Badge variant="success">Solo</Badge>
                        ) : null}
                        {s.medicalExpiringSoon ? (
                          <Badge variant="warning">
                            <AlertTriangle className="size-2.5" />
                            Medical
                          </Badge>
                        ) : null}
                      </div>
                    </TD>
                    <TD className="text-right text-xs font-medium tnum">
                      {s.totalHours.toFixed(1)}
                    </TD>
                    <TD className="text-right text-xs tnum">{s.lessons}</TD>
                    <TD>
                      <div className="flex items-center gap-2">
                        <div className="h-1 w-16 overflow-hidden rounded-full bg-[var(--muted)]">
                          <div
                            className="h-full rounded-full bg-[var(--accent)]"
                            style={{
                              width: `${
                                s.progressTotal > 0
                                  ? (s.progressDone / s.progressTotal) * 100
                                  : 0
                              }%`,
                            }}
                          />
                        </div>
                        <span className="text-2xs text-[var(--muted-foreground)] tnum">
                          {s.progressDone}/{s.progressTotal}
                        </span>
                      </div>
                    </TD>
                    <TD className="text-right">
                      <span
                        className={`text-xs font-medium tnum ${
                          s.owed > 0
                            ? "text-[var(--warning)]"
                            : "text-[var(--muted-foreground)]"
                        }`}
                      >
                        {s.owed > 0 ? formatMoney(s.owed, currency) : "—"}
                      </span>
                    </TD>
                    <TD className="text-right">
                      <Link
                        href={`/students/${s.id}`}
                        className="inline-flex items-center gap-1 text-2xs font-medium text-[var(--accent)]"
                      >
                        Record
                        <ArrowRight className="size-3" />
                      </Link>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </div>

          {/* Cards on phones */}
          <div className="divide-y divide-[var(--border)] md:hidden">
            {filtered.map((s) => (
              <Link
                key={s.id}
                href={`/students/${s.id}`}
                className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-[var(--surface)]"
              >
                <Avatar name={s.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium">{s.name}</p>
                  <p className="truncate text-2xs text-[var(--muted-foreground)]">
                    {s.licenceType ?? "—"} · {s.totalHours.toFixed(1)}h ·{" "}
                    {s.progressDone}/{s.progressTotal} exercises
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {s.owed > 0 ? (
                    <span className="text-2xs font-medium text-[var(--warning)] tnum">
                      {formatMoney(s.owed, currency)}
                    </span>
                  ) : null}
                  {s.medicalExpiringSoon ? (
                    <Badge variant="warning">Medical</Badge>
                  ) : null}
                </div>
              </Link>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}
