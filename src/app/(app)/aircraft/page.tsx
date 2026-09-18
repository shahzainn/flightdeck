import Link from "next/link";
import { AlertTriangle, ArrowRight, Gauge, Plane, Wrench } from "lucide-react";
import { requireUser, isStaff } from "@/lib/rbac";
import { getAircraft, getMaintenanceForecast, getSettings } from "@/lib/queries";
import { formatISODate } from "@/lib/time";
import { formatMoney } from "@/lib/utils";
import { PageHeader } from "@/components/app-shell";
import { Badge, Card, EmptyState } from "@/components/ui/primitives";
import { AircraftFormDialog } from "./aircraft-form";

export const metadata = { title: "Aircraft" };
export const dynamic = "force-dynamic";

export default async function AircraftPage() {
  const user = await requireUser();
  const settings = await getSettings();
  const [fleet, forecast] = await Promise.all([
    getAircraft(true),
    getMaintenanceForecast(settings),
  ]);

  const forecastById = new Map(forecast.map((f) => [f.aircraftId, f]));
  const needsAttention = forecast.filter((f) => f.severity !== "ok");

  return (
    <div>
      <PageHeader
        title="Aircraft"
        description={`${fleet.length} in the fleet · ${
          fleet.filter((a) => a.status === "AIRWORTHY").length
        } serviceable`}
        actions={isStaff(user.role) ? <AircraftFormDialog /> : null}
      />

      <div className="space-y-4 p-4 sm:p-6">
        {needsAttention.length > 0 ? (
          <div className="flex flex-wrap items-start gap-2 rounded-lg border border-[var(--warning)]/30 bg-[var(--warning-subtle)] px-3 py-2.5">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[var(--warning)]" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium text-[var(--warning)]">
                {needsAttention.length} aircraft approaching a limit
              </p>
              <p className="mt-0.5 text-2xs text-[var(--warning)]">
                {needsAttention
                  .map((f) =>
                    f.hoursRemaining !== null
                      ? `${f.tailNumber} — ${f.hoursRemaining.toFixed(1)}h to ${f.nextCheckLabel ?? "check"}${
                          f.daysRemaining !== null
                            ? ` (≈${f.daysRemaining} days at current usage)`
                            : ""
                        }`
                      : `${f.tailNumber} — ${f.status.toLowerCase()}`,
                  )
                  .join(" · ")}
              </p>
            </div>
          </div>
        ) : null}

        {fleet.length === 0 ? (
          <Card>
            <EmptyState
              icon={Plane}
              title="No aircraft yet"
              description="Add the first aircraft to start scheduling."
            />
          </Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {fleet.map((ac) => {
              const f = forecastById.get(ac.id);
              const remaining = f?.hoursRemaining ?? null;

              return (
                <Link
                  key={ac.id}
                  href={`/aircraft/${ac.id}`}
                  className="group rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] p-4 transition-colors hover:border-[var(--border-strong)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold tracking-tight">
                        {ac.tailNumber}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-[var(--muted-foreground)]">
                        {ac.type}
                      </p>
                    </div>
                    <Badge
                      variant={
                        ac.status === "AIRWORTHY"
                          ? "success"
                          : ac.status === "MAINTENANCE"
                            ? "warning"
                            : "danger"
                      }
                    >
                      {ac.status === "AIRWORTHY"
                        ? "Serviceable"
                        : ac.status === "MAINTENANCE"
                          ? "Maintenance"
                          : "Grounded"}
                    </Badge>
                  </div>

                  <dl className="mt-3.5 grid grid-cols-2 gap-3 border-t border-[var(--border)] pt-3">
                    <div>
                      <dt className="flex items-center gap-1 text-2xs text-[var(--muted-foreground)]">
                        <Gauge className="size-3" />
                        Airframe
                      </dt>
                      <dd className="mt-0.5 text-sm font-medium tnum">
                        {Number(ac.totalHours).toFixed(1)}h
                      </dd>
                    </div>
                    <div>
                      <dt className="flex items-center gap-1 text-2xs text-[var(--muted-foreground)]">
                        <Wrench className="size-3" />
                        {ac.nextCheckLabel ?? "Next check"}
                      </dt>
                      <dd
                        className={`mt-0.5 text-sm font-medium tnum ${
                          f?.severity === "critical"
                            ? "text-[var(--danger)]"
                            : f?.severity === "warning"
                              ? "text-[var(--warning)]"
                              : ""
                        }`}
                      >
                        {remaining !== null ? `${remaining.toFixed(1)}h` : "—"}
                      </dd>
                    </div>
                  </dl>

                  {remaining !== null ? (
                    <div className="mt-3">
                      <div className="h-1 overflow-hidden rounded-full bg-[var(--muted)]">
                        <div
                          className={`h-full rounded-full ${
                            f?.severity === "critical"
                              ? "bg-[var(--danger)]"
                              : f?.severity === "warning"
                                ? "bg-[var(--warning)]"
                                : "bg-[var(--success)]"
                          }`}
                          style={{
                            width: `${Math.max(2, Math.min(100, (1 - remaining / 50) * 100))}%`,
                          }}
                        />
                      </div>
                      {f?.daysRemaining !== null &&
                      f?.daysRemaining !== undefined ? (
                        <p className="mt-1.5 text-2xs text-[var(--muted-foreground)]">
                          Projected due{" "}
                          {f.projectedDate
                            ? formatISODate(f.projectedDate, false)
                            : "—"}{" "}
                          at {f.dailyBurn.toFixed(1)}h/day
                          {f.scheduledHours > 0
                            ? ` · ${f.scheduledHours.toFixed(1)}h already booked`
                            : ""}
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-3">
                    <span className="text-xs text-[var(--muted-foreground)]">
                      {formatMoney(ac.hourlyRate, settings.currency)}/hr
                    </span>
                    <span className="flex items-center gap-1 text-2xs font-medium text-[var(--accent)]">
                      Tech log
                      <ArrowRight className="size-3" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
