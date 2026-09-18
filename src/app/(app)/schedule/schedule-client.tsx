"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  LayoutList,
  Rows3,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/primitives";
import { MultiSelect } from "@/components/ui/multi-select";
import { PageHeader } from "@/components/app-shell";
import { AgendaView, Timeline } from "@/components/schedule/timeline";
import {
  BookingDetailDialog,
  CreateBookingDialog,
  type NewBookingSeed,
  type PersonOption,
} from "@/components/schedule/booking-dialogs";
import { addDaysISO, dayOfWeekForISO, formatISODate, isWeekend, relativeDayLabel } from "@/lib/time";
import { cn } from "@/lib/utils";
import type { TimelineBooking, TimelineBlock } from "@/lib/queries";
import type { Aircraft, Role } from "@/db/schema";

type Settings = {
  timezone: string;
  dayStartMinute: number;
  dayEndMinute: number;
  granularity: number;
  weekdaySessionMinutes: number;
  weekendSessionMinutes: number;
  requireBookingApproval: boolean;
};

export function ScheduleClient({
  date,
  todayISO,
  aircraft,
  bookings,
  blocks,
  instructors,
  students,
  settings,
  role,
  currentUserId,
  nowMinute,
  highlight,
}: {
  date: string;
  todayISO: string;
  aircraft: Aircraft[];
  bookings: TimelineBooking[];
  blocks: TimelineBlock[];
  instructors: PersonOption[];
  students: PersonOption[];
  settings: Settings;
  role: Role;
  currentUserId: string;
  nowMinute: number | null;
  highlight: { aircraftId: string; startMinute: number; endMinute: number } | null;
}) {
  const router = useRouter();
  const [view, setView] = React.useState<"timeline" | "agenda">("timeline");
  const [aircraftFilter, setAircraftFilter] = React.useState<string[]>([]);
  const [statusFilter, setStatusFilter] = React.useState<string[]>([]);
  const [selected, setSelected] = React.useState<TimelineBooking | null>(null);
  const [seed, setSeed] = React.useState<NewBookingSeed | null>(null);

  const go = (nextDate: string) => {
    router.push(`/schedule?date=${nextDate}`);
  };

  const visibleAircraft = React.useMemo(
    () =>
      aircraftFilter.length === 0
        ? aircraft
        : aircraft.filter((a) => aircraftFilter.includes(a.id)),
    [aircraft, aircraftFilter],
  );

  const visibleBookings = React.useMemo(
    () =>
      statusFilter.length === 0
        ? bookings
        : bookings.filter((b) => statusFilter.includes(b.status)),
    [bookings, statusFilter],
  );

  const canCreate = role !== "MECHANIC";

  const openCreate = (aircraftId: string, startMinute: number) => {
    const dow = dayOfWeekForISO(date);
    const session = isWeekend(dow)
      ? settings.weekendSessionMinutes
      : settings.weekdaySessionMinutes;
    setSeed({
      aircraftId,
      date,
      startMinute,
      sessionMinutes: session,
      flightMinutes: 60,
    });
  };

  const pending = bookings.filter((b) => b.status === "REQUESTED").length;
  const confirmed = bookings.filter((b) => b.status === "CONFIRMED").length;

  // Utilisation: booked session minutes against total available aircraft time.
  const utilisation = React.useMemo(() => {
    const dayMinutes = settings.dayEndMinute - settings.dayStartMinute;
    const capacity = dayMinutes * visibleAircraft.length;
    if (capacity === 0) return 0;
    const booked = visibleBookings
      .filter((b) => b.status !== "CANCELLED" && b.status !== "DENIED")
      .reduce(
        (sum, b) =>
          sum +
          Math.max(
            0,
            Math.min(b.endMinute, settings.dayEndMinute) -
              Math.max(b.startMinute, settings.dayStartMinute),
          ),
        0,
      );
    return Math.round((booked / capacity) * 100);
  }, [visibleBookings, visibleAircraft, settings]);

  return (
    <div className="flex h-[calc(100dvh-3rem)] flex-col lg:h-dvh">
      <PageHeader
        title="Schedule"
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{formatISODate(date)}</span>
            <span className="text-[var(--border-strong)]">·</span>
            <span>{confirmed} confirmed</span>
            {pending > 0 ? (
              <>
                <span className="text-[var(--border-strong)]">·</span>
                <span className="text-[var(--warning)]">{pending} pending</span>
              </>
            ) : null}
            <span className="text-[var(--border-strong)]">·</span>
            <span>{utilisation}% utilisation</span>
          </span>
        }
        actions={
          <Button asChild size="sm">
            <Link href="/schedule/search">
              <Search />
              Find a slot
            </Link>
          </Button>
        }
      />

      {/* ------------------------------ Toolbar ---------------------------- */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-4 py-2 sm:px-6">
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="iconSm"
            aria-label="Previous day"
            onClick={() => go(addDaysISO(date, -1))}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            size="iconSm"
            aria-label="Next day"
            onClick={() => go(addDaysISO(date, 1))}
          >
            <ChevronRight />
          </Button>
        </div>

        <div className="relative">
          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && go(e.target.value)}
            className="h-7 rounded-md border border-[var(--border-strong)] bg-[var(--surface-raised)] px-2 text-xs transition-colors hover:bg-[var(--surface)] focus-visible:outline-2 focus-visible:outline-[var(--accent)] [color-scheme:light] dark:[color-scheme:dark]"
          />
        </div>

        {date === todayISO ? (
          <Badge variant="accent">Today</Badge>
        ) : (
          <>
            <Button variant="outline" size="sm" onClick={() => go(todayISO)}>
              Today
            </Button>
            <Badge variant="default">
              {relativeDayLabel(date, todayISO)}
            </Badge>
          </>
        )}

        <div className="ml-auto flex items-center gap-2">
          <div className="hidden w-40 sm:block">
            <MultiSelect
              options={aircraft.map((a) => ({
                value: a.id,
                label: a.tailNumber,
                hint: a.type,
              }))}
              selected={aircraftFilter}
              onChange={setAircraftFilter}
              placeholder="All aircraft"
              searchPlaceholder="Filter aircraft…"
            />
          </div>
          <div className="hidden w-36 md:block">
            <MultiSelect
              options={[
                { value: "CONFIRMED", label: "Confirmed" },
                { value: "REQUESTED", label: "Pending" },
                { value: "COMPLETED", label: "Completed" },
              ]}
              selected={statusFilter}
              onChange={setStatusFilter}
              placeholder="All statuses"
              searchPlaceholder="Filter status…"
            />
          </div>

          <div className="flex items-center gap-0.5 rounded-md border border-[var(--border)] bg-[var(--surface)] p-0.5">
            <button
              onClick={() => setView("timeline")}
              aria-label="Timeline view"
              aria-pressed={view === "timeline"}
              className={cn(
                "rounded-[4px] p-1 transition-colors",
                view === "timeline"
                  ? "bg-[var(--surface-raised)] text-[var(--foreground)] shadow-sm"
                  : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]",
              )}
            >
              <Rows3 className="size-3.5" />
            </button>
            <button
              onClick={() => setView("agenda")}
              aria-label="List view"
              aria-pressed={view === "agenda"}
              className={cn(
                "rounded-[4px] p-1 transition-colors",
                view === "agenda"
                  ? "bg-[var(--surface-raised)] text-[var(--foreground)] shadow-sm"
                  : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]",
              )}
            >
              <LayoutList className="size-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Mobile filter row */}
      <div className="flex gap-2 border-b border-[var(--border)] px-4 py-2 sm:hidden">
        <MultiSelect
          options={aircraft.map((a) => ({
            value: a.id,
            label: a.tailNumber,
            hint: a.type,
          }))}
          selected={aircraftFilter}
          onChange={setAircraftFilter}
          placeholder="All aircraft"
        />
        <MultiSelect
          options={[
            { value: "CONFIRMED", label: "Confirmed" },
            { value: "REQUESTED", label: "Pending" },
            { value: "COMPLETED", label: "Completed" },
          ]}
          selected={statusFilter}
          onChange={setStatusFilter}
          placeholder="All statuses"
        />
      </div>

      {/* ------------------------------ Content ---------------------------- */}
      {view === "timeline" ? (
        <Timeline
          date={date}
          aircraft={visibleAircraft}
          bookings={visibleBookings}
          blocks={blocks}
          dayStartMinute={settings.dayStartMinute}
          dayEndMinute={settings.dayEndMinute}
          granularity={settings.granularity}
          role={role}
          currentUserId={currentUserId}
          nowMinute={nowMinute}
          highlight={highlight}
          onSelectBooking={setSelected}
          onCreateAt={openCreate}
          canCreate={canCreate}
        />
      ) : (
        <AgendaView
          aircraft={visibleAircraft}
          bookings={visibleBookings}
          blocks={blocks}
          role={role}
          currentUserId={currentUserId}
          onSelectBooking={setSelected}
        />
      )}

      <BookingDetailDialog
        booking={selected}
        open={selected !== null}
        onOpenChange={(open) => !open && setSelected(null)}
        role={role}
        currentUserId={currentUserId}
        date={date}
      />

      <CreateBookingDialog
        open={seed !== null}
        onOpenChange={(open) => !open && setSeed(null)}
        seed={seed}
        aircraft={aircraft}
        instructors={instructors}
        students={students}
        role={role}
        currentUserId={currentUserId}
        timezone={settings.timezone}
        granularity={settings.granularity}
        requiresApproval={settings.requireBookingApproval}
      />

      {canCreate ? (
        <button
          onClick={() =>
            openCreate(
              visibleAircraft[0]?.id ?? aircraft[0]?.id ?? "",
              Math.max(settings.dayStartMinute, nowMinute ?? 9 * 60),
            )
          }
          className="fixed right-4 bottom-4 z-40 flex size-11 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] shadow-lg transition-colors hover:bg-[var(--accent-hover)] sm:hidden"
          aria-label="New booking"
        >
          <CalendarDays className="size-5" />
        </button>
      ) : null}
    </div>
  );
}
