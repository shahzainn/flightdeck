import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CircleDollarSign,
  Clock,
  Plane,
  Receipt,
  Search,
  TrendingUp,
  Users,
  Wrench,
} from "lucide-react";
import { requireUser } from "@/lib/rbac";
import { isStaff } from "@/lib/rbac";
import {
  getDaySchedule,
  getMaintenanceForecast,
  getPendingRequests,
  getPendingRequestCount,
  getRevenueSummary,
  getSettings,
  getStudentSummary,
  getAircraft,
} from "@/lib/queries";
import { db } from "@/db";
import * as t from "@/db/schema";
import { and, eq, gte, inArray, asc } from "drizzle-orm";
import {
  formatISODate,
  formatMinutes,
  isoDateInZone,
  relativeDayLabel,
  toZoned,
  formatDuration,
} from "@/lib/time";
import { formatMoney, num } from "@/lib/utils";
import { PageHeader } from "@/components/app-shell";
import {
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Stat,
} from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { PendingRequests } from "./pending-requests";

export const metadata = { title: "Dashboard" };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await requireUser();
  const settings = await getSettings();
  const todayISO = isoDateInZone(new Date(), settings.timezone);

  if (user.role === "STUDENT") {
    return <StudentDashboard userId={user.id} firstName={user.firstName} />;
  }

  const [schedule, forecast, pending, pendingCount, revenue, aircraft] =
    await Promise.all([
      getDaySchedule(todayISO, settings),
      getMaintenanceForecast(settings),
      getPendingRequests(8),
      getPendingRequestCount(),
      getRevenueSummary(settings),
      getAircraft(),
    ]);

  const nowMinute = toZoned(new Date(), settings.timezone).minutes;

  // Instructors see only their own flights on the day snapshot.
  const todaysFlights = schedule.bookings
    .filter((b) => b.status !== "CANCELLED" && b.status !== "DENIED")
    .filter((b) =>
      user.role === "INSTRUCTOR" ? b.instructorId === user.id : true,
    )
    .sort((a, b) => a.startMinute - b.startMinute);

  const flownToday = todaysFlights
    .filter((b) => b.status === "COMPLETED")
    .reduce((sum, b) => sum + b.flightMinutes, 0);

  const attention = forecast.filter((f) => f.severity !== "ok");
  const canSeeMoney = isStaff(user.role);

  return (
    <div>
      <PageHeader
        title={`Good ${greeting()}, ${user.firstName}`}
        description={`${formatISODate(todayISO)} · ${settings.name}`}
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/schedule">
                <CalendarClock />
                Today's schedule
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/schedule/search">
                <Search />
                Find a slot
              </Link>
            </Button>
          </>
        }
      />

      <div className="space-y-4 p-4 sm:p-6">
        {/* ------------------------------ Stats ---------------------------- */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat
            label="Flights today"
            value={todaysFlights.length}
            hint={
              flownToday > 0
                ? `${formatDuration(flownToday)} flown so far`
                : "None logged yet"
            }
            icon={Plane}
          />
          <Stat
            label="Pending requests"
            value={pendingCount}
            hint={
              pendingCount === 0 ? "Nothing waiting" : "Awaiting a decision"
            }
            icon={Clock}
            tone={pendingCount > 0 ? "warning" : "default"}
          />
          <Stat
            label="Aircraft available"
            value={`${aircraft.filter((a) => a.status === "AIRWORTHY").length}/${aircraft.length}`}
            hint={
              attention.length > 0
                ? `${attention.length} need attention`
                : "Fleet serviceable"
            }
            icon={Wrench}
            tone={attention.length > 0 ? "warning" : "success"}
          />
          {canSeeMoney ? (
            <Stat
              label="Invoiced this month"
              value={formatMoney(revenue.monthTotal, settings.currency)}
              hint={`${formatMoney(revenue.outstanding, settings.currency)} outstanding`}
              icon={CircleDollarSign}
              tone={revenue.overdue > 0 ? "warning" : "default"}
            />
          ) : (
            <Stat
              label="Your flights today"
              value={
                todaysFlights.filter((b) => b.instructorId === user.id).length
              }
              hint="On your roster"
              icon={Users}
            />
          )}
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {/* --------------------------- Schedule -------------------------- */}
          <Card className="lg:col-span-2">
            <CardHeader>
              <div>
                <CardTitle>Today's schedule</CardTitle>
                <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                  {todaysFlights.length} movement
                  {todaysFlights.length === 1 ? "" : "s"}
                </p>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link href="/schedule">
                  Open timeline
                  <ArrowRight />
                </Link>
              </Button>
            </CardHeader>

            {todaysFlights.length === 0 ? (
              <EmptyState
                icon={CalendarClock}
                title="Nothing on the board today"
                description="No flights are scheduled. Use Find a slot to fill the gaps."
                action={
                  <Button asChild size="sm">
                    <Link href="/schedule/search">
                      <Search />
                      Find a slot
                    </Link>
                  </Button>
                }
              />
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {todaysFlights.slice(0, 8).map((booking) => {
                  const inProgress =
                    nowMinute >= booking.startMinute &&
                    nowMinute < booking.endMinute;
                  return (
                    <Link
                      key={booking.id}
                      href={`/schedule?date=${todayISO}&highlightAircraft=${booking.aircraftId}&highlightStart=${booking.startMinute}&highlightEnd=${booking.endMinute}`}
                      className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-[var(--surface)]"
                    >
                      <span className="w-[84px] shrink-0 text-xs font-medium tnum">
                        {formatMinutes(booking.startMinute)}–
                        {formatMinutes(booking.endMinute)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium">
                          {booking.studentName ?? booking.lessonName ?? "Booking"}
                        </span>
                        <span className="block truncate text-2xs text-[var(--muted-foreground)]">
                          {booking.tailNumber}
                          {booking.instructorName
                            ? ` · ${booking.instructorName}`
                            : " · Solo"}
                          {booking.lessonName && booking.studentName
                            ? ` · ${booking.lessonName}`
                            : ""}
                        </span>
                      </span>
                      {inProgress ? (
                        <Badge variant="accent">Airborne</Badge>
                      ) : (
                        <Badge
                          variant={
                            booking.status === "REQUESTED"
                              ? "warning"
                              : booking.status === "COMPLETED"
                                ? "success"
                                : "default"
                          }
                        >
                          {booking.status.charAt(0) +
                            booking.status.slice(1).toLowerCase()}
                        </Badge>
                      )}
                    </Link>
                  );
                })}
              </div>
            )}
          </Card>

          {/* --------------------------- Fleet ----------------------------- */}
          <Card>
            <CardHeader>
              <CardTitle>Fleet status</CardTitle>
              <Button asChild variant="ghost" size="sm">
                <Link href="/aircraft">
                  All
                  <ArrowRight />
                </Link>
              </Button>
            </CardHeader>
            <div className="divide-y divide-[var(--border)]">
              {forecast.map((f) => (
                <Link
                  key={f.aircraftId}
                  href={`/aircraft/${f.aircraftId}`}
                  className="block px-4 py-2.5 transition-colors hover:bg-[var(--surface)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{f.tailNumber}</span>
                    <Badge
                      variant={
                        f.severity === "critical"
                          ? "danger"
                          : f.severity === "warning"
                            ? "warning"
                            : "success"
                      }
                    >
                      {f.status === "AIRWORTHY"
                        ? f.severity === "ok"
                          ? "Serviceable"
                          : "Check due"
                        : f.status === "MAINTENANCE"
                          ? "In maintenance"
                          : "Grounded"}
                    </Badge>
                  </div>
                  <p className="mt-0.5 truncate text-2xs text-[var(--muted-foreground)]">
                    {f.type}
                  </p>
                  {f.hoursRemaining !== null ? (
                    <div className="mt-1.5">
                      <div className="flex items-center justify-between text-2xs">
                        <span className="text-[var(--muted-foreground)]">
                          {f.nextCheckLabel ?? "Next check"}
                        </span>
                        <span
                          className={
                            f.severity === "ok"
                              ? "text-[var(--muted-foreground)] tnum"
                              : "font-medium text-[var(--warning)] tnum"
                          }
                        >
                          {f.hoursRemaining.toFixed(1)}h left
                        </span>
                      </div>
                      <div className="mt-1 h-1 overflow-hidden rounded-full bg-[var(--muted)]">
                        <div
                          className={`h-full rounded-full ${
                            f.severity === "critical"
                              ? "bg-[var(--danger)]"
                              : f.severity === "warning"
                                ? "bg-[var(--warning)]"
                                : "bg-[var(--success)]"
                          }`}
                          style={{
                            width: `${Math.max(2, Math.min(100, (1 - f.hoursRemaining / 50) * 100))}%`,
                          }}
                        />
                      </div>
                      {f.daysRemaining !== null ? (
                        <p className="mt-1 text-2xs text-[var(--muted-foreground)]">
                          {f.daysRemaining === 0
                            ? "Due now at current usage"
                            : `≈ ${f.daysRemaining} days at ${f.dailyBurn.toFixed(1)}h/day`}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </Link>
              ))}
            </div>
          </Card>
        </div>

        {/* ----------------------- Pending + revenue ----------------------- */}
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <div>
                <CardTitle>Booking requests</CardTitle>
                <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                  Students can&apos;t self-book — every request needs a decision
                  {pendingCount > pending.length
                    ? ` · showing ${pending.length} of ${pendingCount}`
                    : ""}
                </p>
              </div>
            </CardHeader>
            <PendingRequests
              requests={pending.map((r) => ({
                id: r.id,
                studentName: r.studentName,
                instructorName: r.instructorName,
                tailNumber: r.tailNumber,
                lessonName: r.lessonName,
                date: isoDateInZone(r.startTime, settings.timezone),
                startMinute: toZoned(r.startTime, settings.timezone).minutes,
                endMinute: toZoned(r.endTime, settings.timezone).minutes,
              }))}
              todayISO={todayISO}
            />
          </Card>

          {canSeeMoney ? (
            <Card>
              <CardHeader>
                <CardTitle>Revenue</CardTitle>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/invoices">
                    Invoices
                    <ArrowRight />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                <div>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    Invoiced this month
                  </p>
                  <p className="mt-0.5 text-2xl font-semibold tracking-tight tnum">
                    {formatMoney(revenue.monthTotal, settings.currency)}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3 border-t border-[var(--border)] pt-3">
                  <div>
                    <p className="text-2xs text-[var(--muted-foreground)]">
                      Paid this month
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-[var(--success)] tnum">
                      {formatMoney(revenue.paidThisMonth, settings.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-2xs text-[var(--muted-foreground)]">
                      Overdue
                    </p>
                    <p
                      className={`mt-0.5 text-sm font-semibold tnum ${
                        revenue.overdue > 0
                          ? "text-[var(--danger)]"
                          : "text-[var(--muted-foreground)]"
                      }`}
                    >
                      {formatMoney(revenue.overdue, settings.currency)}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2 rounded-md bg-[var(--surface)] p-2.5">
                  <TrendingUp className="mt-px size-3.5 shrink-0 text-[var(--muted-foreground)]" />
                  <p className="text-2xs text-[var(--muted-foreground)]">
                    {revenue.outstanding > 0
                      ? `${formatMoney(revenue.outstanding, settings.currency)} is sitting unpaid across open invoices.`
                      : "Every issued invoice has been settled."}
                  </p>
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Needs attention</CardTitle>
              </CardHeader>
              {attention.length === 0 ? (
                <EmptyState
                  title="Nothing outstanding"
                  description="The whole fleet is serviceable."
                />
              ) : (
                <div className="divide-y divide-[var(--border)]">
                  {attention.map((f) => (
                    <div key={f.aircraftId} className="flex gap-2.5 px-4 py-2.5">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-[var(--warning)]" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium">{f.tailNumber}</p>
                        <p className="text-2xs text-[var(--muted-foreground)]">
                          {f.hoursRemaining !== null
                            ? `${f.hoursRemaining.toFixed(1)}h to ${f.nextCheckLabel ?? "next check"}`
                            : f.status}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "morning";
  if (hour < 18) return "afternoon";
  return "evening";
}

/* -------------------------------------------------------------------------- */
/*                              Student dashboard                             */
/* -------------------------------------------------------------------------- */

async function StudentDashboard({
  userId,
  firstName,
}: {
  userId: string;
  firstName: string;
}) {
  const settings = await getSettings();
  const todayISO = isoDateInZone(new Date(), settings.timezone);
  const summary = await getStudentSummary(userId);

  const upcoming = await db
    .select({
      booking: t.bookings,
      tailNumber: t.aircraft.tailNumber,
      aircraftType: t.aircraft.type,
    })
    .from(t.bookings)
    .innerJoin(t.aircraft, eq(t.bookings.aircraftId, t.aircraft.id))
    .where(
      and(
        eq(t.bookings.studentId, userId),
        gte(t.bookings.startTime, new Date()),
        inArray(t.bookings.status, ["REQUESTED", "CONFIRMED"]),
      ),
    )
    .orderBy(asc(t.bookings.startTime))
    .limit(6);

  const instructorNames = await db.select().from(t.users);
  const nameOf = new Map(
    instructorNames.map((u) => [u.id, `${u.firstName} ${u.lastName}`]),
  );

  const openInvoices = await db
    .select()
    .from(t.invoices)
    .where(
      and(
        eq(t.invoices.studentId, userId),
        inArray(t.invoices.status, ["SENT", "OVERDUE"]),
      ),
    );

  const owed = openInvoices.reduce((sum, i) => sum + num(i.amount), 0);

  return (
    <div>
      <PageHeader
        title={`Good ${greeting()}, ${firstName}`}
        description={`${formatISODate(todayISO)} · ${settings.name}`}
        actions={
          <Button asChild size="sm">
            <Link href="/schedule/search">
              <Search />
              Find a slot
            </Link>
          </Button>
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
            hint="Logged and signed off"
            icon={Plane}
          />
          <Stat
            label="Syllabus"
            value={`${summary.exercisesDone}/${summary.exercisesTotal}`}
            hint="Exercises complete"
            icon={Users}
          />
          <Stat
            label="Balance owing"
            value={formatMoney(owed, settings.currency)}
            hint={
              openInvoices.length === 0
                ? "Nothing outstanding"
                : `${openInvoices.length} open invoice${openInvoices.length === 1 ? "" : "s"}`
            }
            icon={Receipt}
            tone={owed > 0 ? "warning" : "success"}
          />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Your upcoming flights</CardTitle>
            <Button asChild variant="ghost" size="sm">
              <Link href="/schedule">
                Schedule
                <ArrowRight />
              </Link>
            </Button>
          </CardHeader>

          {upcoming.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="Nothing booked yet"
              description="Set your constraints once and we'll show every slot that works for you across the next three months."
              action={
                <Button asChild size="sm">
                  <Link href="/schedule/search">
                    <Search />
                    Find a slot
                  </Link>
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {upcoming.map(({ booking, tailNumber, aircraftType }) => {
                const date = isoDateInZone(booking.startTime, settings.timezone);
                const start = toZoned(booking.startTime, settings.timezone).minutes;
                const end = toZoned(booking.endTime, settings.timezone).minutes;
                return (
                  <Link
                    key={booking.id}
                    href={`/schedule?date=${date}&highlightAircraft=${booking.aircraftId}&highlightStart=${start}&highlightEnd=${end}`}
                    className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-[var(--surface)]"
                  >
                    <div className="w-[92px] shrink-0">
                      <p className="text-xs font-semibold">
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
                        {tailNumber} · {aircraftType}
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
                        : "Awaiting approval"}
                    </Badge>
                  </Link>
                );
              })}
            </div>
          )}
        </Card>

        <div className="grid gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Training progress</CardTitle>
              <Button asChild variant="ghost" size="sm">
                <Link href={`/students/${userId}`}>
                  Full record
                  <ArrowRight />
                </Link>
              </Button>
            </CardHeader>
            <CardContent>
              <div className="flex items-baseline justify-between">
                <span className="text-xs text-[var(--muted-foreground)]">
                  Syllabus complete
                </span>
                <span className="text-sm font-semibold tnum">
                  {summary.exercisesTotal > 0
                    ? Math.round(
                        (summary.exercisesDone / summary.exercisesTotal) * 100,
                      )
                    : 0}
                  %
                </span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[var(--muted)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)]"
                  style={{
                    width: `${
                      summary.exercisesTotal > 0
                        ? (summary.exercisesDone / summary.exercisesTotal) * 100
                        : 0
                    }%`,
                  }}
                />
              </div>
              <p className="mt-2 text-2xs text-[var(--muted-foreground)]">
                {summary.exercisesDone} of {summary.exercisesTotal} exercises
                signed off.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Account</CardTitle>
              <Button asChild variant="ghost" size="sm">
                <Link href="/invoices">
                  Invoices
                  <ArrowRight />
                </Link>
              </Button>
            </CardHeader>
            <CardContent>
              {openInvoices.length === 0 ? (
                <p className="text-xs text-[var(--muted-foreground)]">
                  Your account is settled — nothing outstanding.
                </p>
              ) : (
                <div className="space-y-2">
                  {openInvoices.slice(0, 3).map((invoice) => (
                    <div
                      key={invoice.id}
                      className="flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium">
                          {invoice.number}
                        </p>
                        <p className="text-2xs text-[var(--muted-foreground)]">
                          Due {formatISODate(invoice.dueDate, false)}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs font-semibold tnum">
                        {formatMoney(invoice.amount, settings.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
