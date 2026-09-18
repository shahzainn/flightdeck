import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, gte, asc } from "drizzle-orm";
import {
  ArrowLeft,
  CalendarClock,
  Gauge,
  TrendingUp,
  Wrench,
} from "lucide-react";
import { db } from "@/db";
import * as t from "@/db/schema";
import { requireUser, isStaff, canManageMaintenance } from "@/lib/rbac";
import { getMaintenanceForecast, getSettings } from "@/lib/queries";
import { formatISODate, isoDateInZone, toZoned, formatMinutes } from "@/lib/time";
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
import { EditAircraftButton } from "../aircraft-form";
import { TechLog } from "./tech-log";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [ac] = await db
    .select({ tailNumber: t.aircraft.tailNumber })
    .from(t.aircraft)
    .where(eq(t.aircraft.id, id))
    .limit(1);
  return { title: ac?.tailNumber ?? "Aircraft" };
}

export default async function AircraftDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireUser();
  const settings = await getSettings();

  const [ac] = await db
    .select()
    .from(t.aircraft)
    .where(eq(t.aircraft.id, id))
    .limit(1);
  if (!ac) notFound();

  const [logs, blocks, forecast, upcoming, people] = await Promise.all([
    db
      .select()
      .from(t.maintenanceLogs)
      .where(eq(t.maintenanceLogs.aircraftId, id))
      .orderBy(desc(t.maintenanceLogs.date)),
    db
      .select()
      .from(t.aircraftBlocks)
      .where(
        and(
          eq(t.aircraftBlocks.aircraftId, id),
          gte(t.aircraftBlocks.endTime, new Date()),
        ),
      )
      .orderBy(asc(t.aircraftBlocks.startTime)),
    getMaintenanceForecast(settings),
    db
      .select()
      .from(t.bookings)
      .where(
        and(
          eq(t.bookings.aircraftId, id),
          gte(t.bookings.startTime, new Date()),
          eq(t.bookings.status, "CONFIRMED"),
        ),
      )
      .orderBy(asc(t.bookings.startTime))
      .limit(6),
    db.select().from(t.users),
  ]);

  const nameOf = new Map(
    people.map((p) => [p.id, `${p.firstName} ${p.lastName}`]),
  );

  const f = forecast.find((x) => x.aircraftId === id);
  const openDefects = logs.filter((l) => !l.resolved);

  return (
    <div>
      <PageHeader
        title={ac.tailNumber}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{ac.type}</span>
            <span className="text-[var(--border-strong)]">·</span>
            <span>{ac.seats} seats</span>
            <span className="text-[var(--border-strong)]">·</span>
            <span>{formatMoney(ac.hourlyRate, settings.currency)}/hr</span>
          </span>
        }
        actions={
          <>
            <Button asChild variant="ghost" size="sm">
              <Link href="/aircraft">
                <ArrowLeft />
                Fleet
              </Link>
            </Button>
            {isStaff(user.role) ? (
              <EditAircraftButton
                initial={{
                  id: ac.id,
                  tailNumber: ac.tailNumber,
                  type: ac.type,
                  typeCode: ac.typeCode,
                  seats: ac.seats,
                  totalHours: ac.totalHours,
                  maintenanceDueAt: ac.maintenanceDueAt ?? "",
                  nextCheckLabel: ac.nextCheckLabel ?? "",
                  hourlyRate: ac.hourlyRate,
                  notes: ac.notes ?? "",
                }}
              />
            ) : null}
          </>
        }
      />

      <div className="space-y-4 p-4 sm:p-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat
            label="Airframe hours"
            value={`${num(ac.totalHours).toFixed(1)}h`}
            hint="Total time in service"
            icon={Gauge}
          />
          <Stat
            label={ac.nextCheckLabel ?? "Next check"}
            value={
              f?.hoursRemaining !== null && f?.hoursRemaining !== undefined
                ? `${f.hoursRemaining.toFixed(1)}h`
                : "—"
            }
            hint={
              ac.maintenanceDueAt
                ? `Due at ${num(ac.maintenanceDueAt).toFixed(1)}h`
                : "No limit set"
            }
            icon={Wrench}
            tone={
              f?.severity === "critical"
                ? "danger"
                : f?.severity === "warning"
                  ? "warning"
                  : "success"
            }
          />
          <Stat
            label="Usage rate"
            value={`${(f?.dailyBurn ?? 0).toFixed(1)}h`}
            hint="Per day, trailing 4 weeks"
            icon={TrendingUp}
          />
          <Stat
            label="Projected due"
            value={
              f?.projectedDate ? formatISODate(f.projectedDate, false) : "—"
            }
            hint={
              f?.daysRemaining !== null && f?.daysRemaining !== undefined
                ? `≈ ${f.daysRemaining} days away`
                : "Not enough recent flying"
            }
            icon={CalendarClock}
            tone={
              f?.daysRemaining !== null &&
              f?.daysRemaining !== undefined &&
              f.daysRemaining <= 7
                ? "warning"
                : "default"
            }
          />
        </div>

        {/* Forecast explainer — shows the arithmetic rather than a bare number. */}
        {f && f.hoursRemaining !== null ? (
          <Card>
            <CardHeader>
              <CardTitle>Maintenance forecast</CardTitle>
              <Badge
                variant={
                  f.severity === "critical"
                    ? "danger"
                    : f.severity === "warning"
                      ? "warning"
                      : "success"
                }
              >
                {f.severity === "critical"
                  ? "Action needed"
                  : f.severity === "warning"
                    ? "Approaching limit"
                    : "In tolerance"}
              </Badge>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="h-2 overflow-hidden rounded-full bg-[var(--muted)]">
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
              <dl className="grid gap-3 text-xs sm:grid-cols-3">
                <div>
                  <dt className="text-[var(--muted-foreground)]">
                    Hours remaining
                  </dt>
                  <dd className="mt-0.5 font-medium tnum">
                    {f.hoursRemaining.toFixed(1)}h
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--muted-foreground)]">
                    Already booked ahead
                  </dt>
                  <dd className="mt-0.5 font-medium tnum">
                    {f.scheduledHours.toFixed(1)}h
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--muted-foreground)]">
                    Recent usage
                  </dt>
                  <dd className="mt-0.5 font-medium tnum">
                    {f.dailyBurn.toFixed(2)}h/day
                  </dd>
                </div>
              </dl>
              <p className="rounded-md bg-[var(--surface)] p-2.5 text-xs text-[var(--muted-foreground)]">
                {f.scheduledHours >= f.hoursRemaining
                  ? `The ${f.scheduledHours.toFixed(1)} hours already on the books exceed the ${f.hoursRemaining.toFixed(1)} hours left before the ${ac.nextCheckLabel ?? "next check"}. Something will need moving, or the check bringing forward.`
                  : f.daysRemaining !== null
                    ? `At the trailing four-week average of ${f.dailyBurn.toFixed(1)} hours a day, the ${ac.nextCheckLabel ?? "next check"} falls due around ${f.projectedDate ? formatISODate(f.projectedDate) : "—"}.`
                    : "Not enough recent flying to project a date."}
              </p>
            </CardContent>
          </Card>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <TechLog
              aircraftId={ac.id}
              aircraftStatus={ac.status}
              currentHours={ac.totalHours}
              canEdit={canManageMaintenance(user.role)}
              logs={logs.map((l) => ({
                id: l.id,
                kind: l.kind,
                description: l.description,
                hoursAtService: l.hoursAtService,
                date: l.date,
                resolved: l.resolved,
                groundsAircraft: l.groundsAircraft,
                mechanicName: l.mechanicId
                  ? (nameOf.get(l.mechanicId) ?? null)
                  : null,
              }))}
              blocks={blocks.map((b) => ({
                id: b.id,
                reason: b.reason,
                startsAt: b.startTime.toISOString(),
                endsAt: b.endTime.toISOString(),
                label: `${formatISODate(isoDateInZone(b.startTime, settings.timezone))} → ${formatISODate(isoDateInZone(b.endTime, settings.timezone))}`,
              }))}
              todayISO={isoDateInZone(new Date(), settings.timezone)}
              timezone={settings.timezone}
            />
          </div>

          <div className="space-y-4">
            {openDefects.length > 0 ? (
              <Card>
                <CardHeader>
                  <CardTitle>Open items</CardTitle>
                  <Badge variant="warning">{openDefects.length}</Badge>
                </CardHeader>
                <div className="divide-y divide-[var(--border)]">
                  {openDefects.map((l) => (
                    <div key={l.id} className="px-4 py-2.5">
                      <div className="flex items-center gap-1.5">
                        <Badge
                          variant={l.groundsAircraft ? "danger" : "warning"}
                        >
                          {l.kind.replace("_", " ").toLowerCase()}
                        </Badge>
                        <span className="text-2xs text-[var(--muted-foreground)]">
                          {formatISODate(l.date, false)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                        {l.description}
                      </p>
                    </div>
                  ))}
                </div>
              </Card>
            ) : null}

            <Card>
              <CardHeader>
                <CardTitle>Coming up</CardTitle>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/schedule">Schedule</Link>
                </Button>
              </CardHeader>
              {upcoming.length === 0 ? (
                <EmptyState
                  title="Nothing booked"
                  description="This aircraft is free for the foreseeable."
                />
              ) : (
                <div className="divide-y divide-[var(--border)]">
                  {upcoming.map((b) => {
                    const date = isoDateInZone(b.startTime, settings.timezone);
                    return (
                      <Link
                        key={b.id}
                        href={`/schedule?date=${date}&highlightAircraft=${b.aircraftId}&highlightStart=${toZoned(b.startTime, settings.timezone).minutes}&highlightEnd=${toZoned(b.endTime, settings.timezone).minutes}`}
                        className="block px-4 py-2.5 transition-colors hover:bg-[var(--surface)]"
                      >
                        <p className="text-xs font-medium">
                          {formatISODate(date, false)} ·{" "}
                          <span className="tnum">
                            {formatMinutes(
                              toZoned(b.startTime, settings.timezone).minutes,
                            )}
                          </span>
                        </p>
                        <p className="mt-0.5 truncate text-2xs text-[var(--muted-foreground)]">
                          {b.studentId ? nameOf.get(b.studentId) : "Unassigned"}
                          {b.lessonName ? ` · ${b.lessonName}` : ""}
                        </p>
                      </Link>
                    );
                  })}
                </div>
              )}
            </Card>

            {ac.notes ? (
              <Card>
                <CardHeader>
                  <CardTitle>Notes</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-xs text-[var(--muted-foreground)]">
                    {ac.notes}
                  </p>
                </CardContent>
              </Card>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
