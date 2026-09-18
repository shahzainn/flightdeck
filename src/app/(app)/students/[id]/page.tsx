import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import {
  ArrowLeft,
  CalendarClock,
  Clock,
  Mail,
  MapPin,
  Phone,
  Plane,
  Receipt,
} from "lucide-react";
import { db } from "@/db";
import * as t from "@/db/schema";
import { requireUser, isStaff } from "@/lib/rbac";
import { getSettings, getStudentSummary } from "@/lib/queries";
import {
  formatISODate,
  formatMinutes,
  isoDateInZone,
  relativeDayLabel,
  toZoned,
} from "@/lib/time";
import { formatMoney, num } from "@/lib/utils";
import { PageHeader } from "@/components/app-shell";
import {
  Avatar,
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Stat,
} from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { ProgressChecklist } from "./progress-checklist";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [student] = await db
    .select({ firstName: t.users.firstName, lastName: t.users.lastName })
    .from(t.users)
    .where(eq(t.users.id, id))
    .limit(1);
  return {
    title: student ? `${student.firstName} ${student.lastName}` : "Student",
  };
}

export default async function StudentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireUser();

  // A student may only ever open their own record.
  if (user.role === "STUDENT" && user.id !== id) redirect(`/students/${user.id}`);
  if (user.role === "MECHANIC") redirect("/dashboard");

  const [student] = await db
    .select()
    .from(t.users)
    .where(eq(t.users.id, id))
    .limit(1);
  if (!student || student.role !== "STUDENT") notFound();

  const settings = await getSettings();
  const todayISO = isoDateInZone(new Date(), settings.timezone);
  const summary = await getStudentSummary(id);

  const [flights, progressRows, exercises, invoices, people] = await Promise.all([
    db
      .select({
        booking: t.bookings,
        tailNumber: t.aircraft.tailNumber,
      })
      .from(t.bookings)
      .innerJoin(t.aircraft, eq(t.bookings.aircraftId, t.aircraft.id))
      .where(eq(t.bookings.studentId, id))
      .orderBy(desc(t.bookings.startTime))
      .limit(40),
    db
      .select()
      .from(t.studentProgress)
      .where(eq(t.studentProgress.studentId, id)),
    db.select().from(t.syllabusExercises).orderBy(asc(t.syllabusExercises.order)),
    db
      .select()
      .from(t.invoices)
      .where(eq(t.invoices.studentId, id))
      .orderBy(desc(t.invoices.issuedDate)),
    db.select().from(t.users),
  ]);

  const nameOf = new Map(
    people.map((p) => [p.id, `${p.firstName} ${p.lastName}`]),
  );

  const progressByExercise = new Map(
    progressRows.map((p) => [p.exerciseId, p]),
  );

  const now = Date.now();
  const upcoming = flights
    .filter(
      (f) =>
        f.booking.startTime.getTime() > now &&
        (f.booking.status === "CONFIRMED" || f.booking.status === "REQUESTED"),
    )
    .sort((a, b) => a.booking.startTime.getTime() - b.booking.startTime.getTime());

  const past = flights.filter(
    (f) => f.booking.status === "COMPLETED",
  );

  const owed = invoices
    .filter((i) => i.status === "SENT" || i.status === "OVERDUE")
    .reduce((s, i) => s + num(i.amount), 0);

  const name = `${student.firstName} ${student.lastName}`;

  return (
    <div>
      <PageHeader
        title={name}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{student.licenceType ?? "Student pilot"}</span>
            {student.soloCleared ? (
              <>
                <span className="text-[var(--border-strong)]">·</span>
                <span className="text-[var(--success)]">Solo cleared</span>
              </>
            ) : null}
            {student.medicalExpiry ? (
              <>
                <span className="text-[var(--border-strong)]">·</span>
                <span
                  className={
                    student.medicalExpiry <= todayISO
                      ? "text-[var(--danger)]"
                      : ""
                  }
                >
                  Medical to {formatISODate(student.medicalExpiry, false)}
                </span>
              </>
            ) : null}
          </span>
        }
        actions={
          user.role !== "STUDENT" ? (
            <Button asChild variant="ghost" size="sm">
              <Link href="/students">
                <ArrowLeft />
                Students
              </Link>
            </Button>
          ) : null
        }
      />

      <div className="space-y-4 p-4 sm:p-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat
            label="Total hours"
            value={summary.totalHours.toFixed(1)}
            hint={`${summary.dualHours.toFixed(1)} dual · ${summary.soloHours.toFixed(1)} solo`}
            icon={Clock}
          />
          <Stat
            label="Lessons flown"
            value={summary.completedLessons}
            hint="Completed and logged"
            icon={Plane}
          />
          <Stat
            label="Syllabus"
            value={`${summary.exercisesDone}/${summary.exercisesTotal}`}
            hint={`${
              summary.exercisesTotal > 0
                ? Math.round(
                    (summary.exercisesDone / summary.exercisesTotal) * 100,
                  )
                : 0
            }% complete`}
          />
          <Stat
            label="Balance owing"
            value={formatMoney(owed, settings.currency)}
            hint={`${invoices.length} invoice${invoices.length === 1 ? "" : "s"} on record`}
            icon={Receipt}
            tone={owed > 0 ? "warning" : "success"}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle>Upcoming</CardTitle>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/schedule/search">Find a slot</Link>
                </Button>
              </CardHeader>
              {upcoming.length === 0 ? (
                <EmptyState
                  icon={CalendarClock}
                  title="Nothing booked"
                  description="No confirmed or pending flights."
                />
              ) : (
                <div className="divide-y divide-[var(--border)]">
                  {upcoming.map(({ booking, tailNumber }) => {
                    const date = isoDateInZone(
                      booking.startTime,
                      settings.timezone,
                    );
                    const start = toZoned(
                      booking.startTime,
                      settings.timezone,
                    ).minutes;
                    const end = toZoned(
                      booking.endTime,
                      settings.timezone,
                    ).minutes;
                    return (
                      <Link
                        key={booking.id}
                        href={`/schedule?date=${date}&highlightAircraft=${booking.aircraftId}&highlightStart=${start}&highlightEnd=${end}`}
                        className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-[var(--surface)]"
                      >
                        <div className="w-[92px] shrink-0">
                          <p className="text-xs font-medium">
                            {relativeDayLabel(date, todayISO)}
                          </p>
                          <p className="text-2xs text-[var(--muted-foreground)] tnum">
                            {formatMinutes(start)}–{formatMinutes(end)}
                          </p>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium">
                            {booking.lessonName ?? "Flight"}
                          </p>
                          <p className="truncate text-2xs text-[var(--muted-foreground)]">
                            {tailNumber}
                            {booking.instructorId
                              ? ` · ${nameOf.get(booking.instructorId)}`
                              : " · Solo"}
                          </p>
                        </div>
                        <Badge
                          variant={
                            booking.status === "CONFIRMED" ? "accent" : "warning"
                          }
                        >
                          {booking.status === "CONFIRMED"
                            ? "Confirmed"
                            : "Pending"}
                        </Badge>
                      </Link>
                    );
                  })}
                </div>
              )}
            </Card>

            <ProgressChecklist
              studentId={id}
              canEdit={user.role === "INSTRUCTOR" || isStaff(user.role)}
              exercises={exercises.map((ex) => {
                const p = progressByExercise.get(ex.id);
                return {
                  id: ex.id,
                  code: ex.code,
                  name: ex.name,
                  completed: p?.completed ?? false,
                  instructorName: p?.instructorId
                    ? (nameOf.get(p.instructorId) ?? null)
                    : null,
                  completedAt: p?.completedAt
                    ? isoDateInZone(p.completedAt, settings.timezone)
                    : null,
                };
              })}
            />

            <Card>
              <CardHeader>
                <CardTitle>Flight log</CardTitle>
                <p className="text-xs text-[var(--muted-foreground)]">
                  {past.length} logged
                </p>
              </CardHeader>
              {past.length === 0 ? (
                <EmptyState
                  icon={Plane}
                  title="No flights logged yet"
                  description="Completed flights appear here with their Hobbs times."
                />
              ) : (
                <div className="max-h-96 divide-y divide-[var(--border)] overflow-y-auto scrollbar-thin">
                  {past.map(({ booking, tailNumber }) => {
                    const date = isoDateInZone(
                      booking.startTime,
                      settings.timezone,
                    );
                    return (
                      <div
                        key={booking.id}
                        className="flex items-center gap-3 px-4 py-2.5"
                      >
                        <span className="w-[76px] shrink-0 text-2xs text-[var(--muted-foreground)] tnum">
                          {formatISODate(date, false)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-medium">
                            {booking.lessonName ?? "Flight"}
                          </p>
                          <p className="truncate text-2xs text-[var(--muted-foreground)]">
                            {tailNumber}
                            {booking.instructorId
                              ? ` · ${nameOf.get(booking.instructorId)}`
                              : " · Solo"}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs font-medium tnum">
                          {(booking.flightMinutes / 60).toFixed(1)}h
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>

          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Contact</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <Avatar name={name} size="lg" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{name}</p>
                    <p className="truncate text-2xs text-[var(--muted-foreground)]">
                      {student.licenceType ?? "Student pilot"}
                    </p>
                  </div>
                </div>

                <dl className="space-y-2 border-t border-[var(--border)] pt-3 text-xs">
                  <div className="flex items-start gap-2">
                    <Mail className="mt-0.5 size-3.5 shrink-0 text-[var(--muted-foreground)]" />
                    <dd className="min-w-0 break-all">{student.email}</dd>
                  </div>
                  {student.phone ? (
                    <div className="flex items-start gap-2">
                      <Phone className="mt-0.5 size-3.5 shrink-0 text-[var(--muted-foreground)]" />
                      <dd>{student.phone}</dd>
                    </div>
                  ) : null}
                  {student.addressLine1 ? (
                    <div className="flex items-start gap-2">
                      <MapPin className="mt-0.5 size-3.5 shrink-0 text-[var(--muted-foreground)]" />
                      <dd>
                        {student.addressLine1}
                        {student.city ? `, ${student.city}` : ""}
                        {student.postcode ? `, ${student.postcode}` : ""}
                      </dd>
                    </div>
                  ) : null}
                </dl>

                {student.notes ? (
                  <p className="rounded-md bg-[var(--surface)] p-2.5 text-2xs text-[var(--muted-foreground)]">
                    {student.notes}
                  </p>
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Invoices</CardTitle>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/invoices">All</Link>
                </Button>
              </CardHeader>
              {invoices.length === 0 ? (
                <EmptyState title="No invoices" />
              ) : (
                <div className="divide-y divide-[var(--border)]">
                  {invoices.slice(0, 6).map((invoice) => (
                    <div
                      key={invoice.id}
                      className="flex items-center justify-between gap-2 px-4 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium">
                          {invoice.number}
                        </p>
                        <p className="text-2xs text-[var(--muted-foreground)]">
                          Due {formatISODate(invoice.dueDate, false)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className="text-xs font-medium tnum">
                          {formatMoney(invoice.amount, settings.currency)}
                        </span>
                        <Badge
                          variant={
                            invoice.status === "PAID"
                              ? "success"
                              : invoice.status === "OVERDUE"
                                ? "danger"
                                : invoice.status === "SENT"
                                  ? "warning"
                                  : "default"
                          }
                        >
                          {invoice.status.charAt(0) +
                            invoice.status.slice(1).toLowerCase()}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
