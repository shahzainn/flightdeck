"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Plane, Wrench, AlertTriangle, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMinutes, formatDuration } from "@/lib/time";
import type { TimelineBooking, TimelineBlock } from "@/lib/queries";
import type { Aircraft, Role, BookingStatus } from "@/db/schema";

/* -------------------------------------------------------------------------- */
/*                                  Geometry                                  */
/* -------------------------------------------------------------------------- */

/** Pixels per hour. Dense enough to read a 12-hour day without scrolling far. */
const PX_PER_HOUR_DESKTOP = 132;
const PX_PER_HOUR_MOBILE = 96;
const ROW_HEIGHT = 56;
const GUTTER_WIDTH = 132;
const GUTTER_WIDTH_MOBILE = 92;

export type TimelineProps = {
  date: string;
  aircraft: Aircraft[];
  bookings: TimelineBooking[];
  blocks: TimelineBlock[];
  dayStartMinute: number;
  dayEndMinute: number;
  granularity: number;
  role: Role;
  currentUserId: string;
  /** Local minutes-from-midnight now, or null when not viewing today. */
  nowMinute: number | null;
  highlight?: { aircraftId: string; startMinute: number; endMinute: number } | null;
  onSelectBooking: (booking: TimelineBooking) => void;
  onCreateAt: (aircraftId: string, startMinute: number) => void;
  canCreate: boolean;
};

const STATUS_STYLES: Record<
  BookingStatus,
  { bar: string; text: string; label: string }
> = {
  CONFIRMED: {
    bar: "bg-[var(--accent-subtle)] border-[var(--accent)]/45 hover:border-[var(--accent)]",
    text: "text-[var(--accent-subtle-foreground)]",
    label: "Confirmed",
  },
  REQUESTED: {
    bar: "bg-[var(--warning-subtle)] border-[var(--warning)]/45 border-dashed hover:border-[var(--warning)]",
    text: "text-[var(--warning)]",
    label: "Requested",
  },
  COMPLETED: {
    bar: "bg-[var(--muted)] border-[var(--border-strong)] hover:border-[var(--muted-foreground)]",
    text: "text-[var(--muted-foreground)]",
    label: "Completed",
  },
  CANCELLED: {
    bar: "bg-transparent border-[var(--border)] border-dashed",
    text: "text-[var(--muted-foreground)]",
    label: "Cancelled",
  },
  DENIED: {
    bar: "bg-transparent border-[var(--border)] border-dashed",
    text: "text-[var(--muted-foreground)]",
    label: "Declined",
  },
};

export function Timeline({
  date,
  aircraft,
  bookings,
  blocks,
  dayStartMinute,
  dayEndMinute,
  granularity,
  role,
  currentUserId,
  nowMinute,
  highlight,
  onSelectBooking,
  onCreateAt,
  canCreate,
}: TimelineProps) {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const [isMobile, setIsMobile] = React.useState(false);

  React.useEffect(() => {
    const query = window.matchMedia("(max-width: 640px)");
    const update = () => setIsMobile(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const pxPerHour = isMobile ? PX_PER_HOUR_MOBILE : PX_PER_HOUR_DESKTOP;
  const gutter = isMobile ? GUTTER_WIDTH_MOBILE : GUTTER_WIDTH;
  const pxPerMinute = pxPerHour / 60;
  const totalMinutes = dayEndMinute - dayStartMinute;
  const trackWidth = totalMinutes * pxPerMinute;

  const x = React.useCallback(
    (minute: number) => (minute - dayStartMinute) * pxPerMinute,
    [dayStartMinute, pxPerMinute],
  );

  const hours = React.useMemo(() => {
    const out: number[] = [];
    for (let m = dayStartMinute; m <= dayEndMinute; m += 60) out.push(m);
    return out;
  }, [dayStartMinute, dayEndMinute]);

  // Bring the highlighted slot — or the current time — into view on open.
  // Deferred by a frame so the track has been laid out and `clientWidth` is
  // real; measuring during the same paint scrolls to the wrong place.
  React.useEffect(() => {
    const target = highlight
      ? highlight.startMinute
      : nowMinute !== null
        ? nowMinute
        : null;
    if (target === null) return;

    // Two frames: the first lets the track lay out, the second lands the
    // scroll after any layout-driven adjustment. Assigned rather than
    // animated — a smooth scroll here gets interrupted by the same layout
    // pass we are waiting on.
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        const el = scrollRef.current;
        if (!el || el.clientWidth === 0) return;
        el.scrollLeft = Math.max(0, x(target) - el.clientWidth / 3);
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [highlight, nowMinute, x]);

  const bookingsByAircraft = React.useMemo(() => {
    const map = new Map<string, TimelineBooking[]>();
    for (const b of bookings) {
      const list = map.get(b.aircraftId) ?? [];
      list.push(b);
      map.set(b.aircraftId, list);
    }
    return map;
  }, [bookings]);

  const blocksByAircraft = React.useMemo(() => {
    const map = new Map<string, TimelineBlock[]>();
    for (const b of blocks) {
      const list = map.get(b.aircraftId) ?? [];
      list.push(b);
      map.set(b.aircraftId, list);
    }
    return map;
  }, [blocks]);

  /** Turn a click on empty track into a snapped start time. */
  const handleTrackClick = (
    event: React.MouseEvent<HTMLDivElement>,
    aircraftId: string,
  ) => {
    if (!canCreate) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const minute = dayStartMinute + (event.clientX - rect.left) / pxPerMinute;
    const snapped = Math.round(minute / granularity) * granularity;
    onCreateAt(aircraftId, Math.max(dayStartMinute, Math.min(snapped, dayEndMinute - granularity)));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* Sizes to its rows rather than stretching, so the horizontal
          scrollbar stays directly under the tracks instead of at the foot
          of the viewport. */}
      <div
        ref={scrollRef}
        className="min-h-0 max-h-full overflow-auto scrollbar-thin"
      >
        <div
          className="relative"
          style={{ width: gutter + trackWidth, minWidth: "100%" }}
        >
          {/* ------------------------- Hour ruler ------------------------- */}
          <div className="sticky top-0 z-20 flex h-8 border-b border-[var(--border)] bg-[var(--background)]">
            <div
              className="sticky left-0 z-10 shrink-0 border-r border-[var(--border)] bg-[var(--background)]"
              style={{ width: gutter }}
            />
            <div className="relative" style={{ width: trackWidth }}>
              {hours.map((minute) => (
                <div
                  key={minute}
                  className="absolute top-0 flex h-8 items-center"
                  style={{ left: x(minute) }}
                >
                  <span className="-translate-x-1/2 px-1 text-2xs font-medium text-[var(--muted-foreground)] tnum">
                    {formatMinutes(minute)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* --------------------------- Rows ----------------------------- */}
          {aircraft.map((ac) => {
            const rowBookings = bookingsByAircraft.get(ac.id) ?? [];
            const rowBlocks = blocksByAircraft.get(ac.id) ?? [];
            const unavailable = ac.status !== "AIRWORTHY";

            return (
              <div
                key={ac.id}
                className="flex border-b border-[var(--border)]"
                style={{ height: ROW_HEIGHT }}
              >
                {/* Aircraft gutter — pinned while the track scrolls. */}
                <div
                  className="sticky left-0 z-10 flex shrink-0 flex-col justify-center border-r border-[var(--border)] bg-[var(--background)] px-2.5"
                  style={{ width: gutter }}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-xs font-semibold tracking-tight">
                      {ac.tailNumber}
                    </span>
                    {unavailable ? (
                      <Wrench className="size-3 shrink-0 text-[var(--warning)]" />
                    ) : null}
                  </div>
                  <span className="truncate text-2xs text-[var(--muted-foreground)]">
                    {ac.type}
                  </span>
                </div>

                {/* Track */}
                <div
                  className={cn(
                    "relative",
                    canCreate && !unavailable
                      ? "cursor-copy"
                      : "cursor-default",
                    unavailable && "bg-[var(--muted)]/40",
                  )}
                  style={{ width: trackWidth }}
                  onClick={(e) => !unavailable && handleTrackClick(e, ac.id)}
                >
                  {/* Quarter-hour and hour gridlines */}
                  {Array.from({
                    length: Math.floor(totalMinutes / granularity) + 1,
                  }).map((_, i) => {
                    const minute = dayStartMinute + i * granularity;
                    const isHour = minute % 60 === 0;
                    return (
                      <div
                        key={minute}
                        className={cn(
                          "absolute inset-y-0 w-px",
                          isHour
                            ? "bg-[var(--border)]"
                            : "bg-[var(--border)]/40",
                        )}
                        style={{ left: x(minute) }}
                      />
                    );
                  })}

                  {/* Maintenance blocks sit under bookings. */}
                  {rowBlocks.map((block) => (
                    <div
                      key={block.id}
                      title={block.reason}
                      className="absolute inset-y-1 z-[1] flex items-center gap-1 overflow-hidden rounded border border-[var(--warning)]/40 bg-[var(--warning-subtle)] px-1.5"
                      style={{
                        left: x(Math.max(block.startMinute, dayStartMinute)),
                        width: Math.max(
                          4,
                          x(Math.min(block.endMinute, dayEndMinute)) -
                            x(Math.max(block.startMinute, dayStartMinute)),
                        ),
                      }}
                    >
                      <Wrench className="size-3 shrink-0 text-[var(--warning)]" />
                      <span className="truncate text-2xs font-medium text-[var(--warning)]">
                        {block.reason}
                      </span>
                    </div>
                  ))}

                  {/* Highlighted search result */}
                  {highlight && highlight.aircraftId === ac.id ? (
                    <div
                      className="pointer-events-none absolute inset-y-1 z-[5] rounded-md border-2 border-[var(--accent)] bg-[var(--accent)]/10 animate-highlight"
                      style={{
                        left: x(highlight.startMinute),
                        width: Math.max(
                          8,
                          x(highlight.endMinute) - x(highlight.startMinute),
                        ),
                      }}
                    >
                      <span className="absolute -top-0.5 left-1 text-2xs font-semibold text-[var(--accent)]">
                        Your slot
                      </span>
                    </div>
                  ) : null}

                  {/* Bookings */}
                  {rowBookings.map((booking) => (
                    <BookingBar
                      key={booking.id}
                      booking={booking}
                      left={x(Math.max(booking.startMinute, dayStartMinute))}
                      width={Math.max(
                        18,
                        x(Math.min(booking.endMinute, dayEndMinute)) -
                          x(Math.max(booking.startMinute, dayStartMinute)),
                      )}
                      role={role}
                      currentUserId={currentUserId}
                      onClick={() => onSelectBooking(booking)}
                    />
                  ))}
                </div>
              </div>
            );
          })}

          {/* Now-line spans every row. */}
          {nowMinute !== null &&
          nowMinute >= dayStartMinute &&
          nowMinute <= dayEndMinute ? (
            <div
              className="pointer-events-none absolute top-8 bottom-0 z-[15] w-px bg-[var(--danger)]"
              style={{ left: gutter + x(nowMinute) }}
            >
              <div className="absolute -top-1 -left-[3px] size-[7px] rounded-full bg-[var(--danger)]" />
            </div>
          ) : null}

          {aircraft.length === 0 ? (
            <div className="flex h-32 items-center justify-center">
              <p className="text-sm text-[var(--muted-foreground)]">
                No aircraft match this filter.
              </p>
            </div>
          ) : null}
        </div>
      </div>

      {canCreate ? (
        <div className="hidden shrink-0 items-center gap-1.5 border-t border-[var(--border)] px-4 py-1.5 text-2xs text-[var(--muted-foreground)] sm:flex">
          <Clock className="size-3" />
          Click any empty stretch of a track to start a booking at that time.
        </div>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                Booking bar                                 */
/* -------------------------------------------------------------------------- */

function BookingBar({
  booking,
  left,
  width,
  role,
  currentUserId,
  onClick,
}: {
  booking: TimelineBooking;
  left: number;
  width: number;
  role: Role;
  currentUserId: string;
  onClick: () => void;
}) {
  const style = STATUS_STYLES[booking.status];

  // Students see that a slot is taken, never by whom — unless it's theirs.
  const isOwn =
    booking.studentId === currentUserId || booking.instructorId === currentUserId;
  const anonymise = role === "STUDENT" && !isOwn;

  const primary = anonymise
    ? "Booked"
    : (booking.studentName ?? booking.lessonName ?? "Booking");
  const secondary = anonymise
    ? formatDuration(booking.endMinute - booking.startMinute)
    : booking.instructorName
      ? booking.instructorName
      : booking.flightType === "SOLO"
        ? "Solo"
        : "No instructor";

  const compact = width < 92;

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={`${formatMinutes(booking.startMinute)}–${formatMinutes(booking.endMinute)} · ${primary}`}
      className={cn(
        "absolute inset-y-1 z-[2] flex flex-col justify-center overflow-hidden rounded-md border px-1.5 text-left transition-colors",
        style.bar,
        anonymise && "items-center justify-center",
      )}
      style={{ left, width }}
    >
      {compact ? (
        <span className={cn("truncate text-2xs font-medium", style.text)}>
          {anonymise ? "•" : primary.split(" ")[0]}
        </span>
      ) : (
        <>
          <span
            className={cn(
              "flex w-full items-center gap-1 truncate text-2xs font-semibold",
              style.text,
            )}
          >
            {booking.status === "REQUESTED" ? (
              <AlertTriangle className="size-2.5 shrink-0" />
            ) : booking.flightType === "SOLO" ? (
              <Plane className="size-2.5 shrink-0" />
            ) : null}
            <span className="truncate">{primary}</span>
          </span>
          <span className="w-full truncate text-2xs text-[var(--muted-foreground)] tnum">
            {formatMinutes(booking.startMinute)}–
            {formatMinutes(booking.endMinute)}
            {!anonymise && width > 150 ? ` · ${secondary}` : ""}
          </span>
        </>
      )}
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/*                          Mobile agenda alternative                         */
/* -------------------------------------------------------------------------- */

/**
 * A stacked list for narrow screens. The timeline still works on a phone by
 * scrolling horizontally, but on the ramp a vertical list is quicker to read.
 */
export function AgendaView({
  aircraft,
  bookings,
  blocks,
  role,
  currentUserId,
  onSelectBooking,
}: {
  aircraft: Aircraft[];
  bookings: TimelineBooking[];
  blocks: TimelineBlock[];
  role: Role;
  currentUserId: string;
  onSelectBooking: (b: TimelineBooking) => void;
}) {
  const byAircraft = React.useMemo(() => {
    const map = new Map<string, TimelineBooking[]>();
    for (const b of bookings) {
      const list = map.get(b.aircraftId) ?? [];
      list.push(b);
      map.set(b.aircraftId, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.startMinute - b.startMinute);
    }
    return map;
  }, [bookings]);

  return (
    <div className="flex-1 overflow-y-auto scrollbar-thin">
      {aircraft.map((ac) => {
        const list = byAircraft.get(ac.id) ?? [];
        const acBlocks = blocks.filter((b) => b.aircraftId === ac.id);

        return (
          <section key={ac.id} className="border-b border-[var(--border)]">
            <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface)] px-4 py-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold">
                  {ac.tailNumber}
                </p>
                <p className="truncate text-2xs text-[var(--muted-foreground)]">
                  {ac.type}
                </p>
              </div>
              <span className="shrink-0 text-2xs text-[var(--muted-foreground)]">
                {list.length === 0
                  ? "Free all day"
                  : `${list.length} booking${list.length === 1 ? "" : "s"}`}
              </span>
            </header>

            {acBlocks.map((block) => (
              <div
                key={block.id}
                className="flex items-center gap-2 border-b border-[var(--border)] bg-[var(--warning-subtle)] px-4 py-2"
              >
                <Wrench className="size-3.5 shrink-0 text-[var(--warning)]" />
                <span className="text-xs font-medium text-[var(--warning)]">
                  {block.reason}
                </span>
                <span className="ml-auto text-2xs text-[var(--warning)] tnum">
                  {formatMinutes(block.startMinute)}–
                  {formatMinutes(block.endMinute)}
                </span>
              </div>
            ))}

            {list.length === 0 && acBlocks.length === 0 ? (
              <p className="px-4 py-3 text-xs text-[var(--muted-foreground)]">
                Nothing booked.
              </p>
            ) : null}

            {list.map((booking) => {
              const isOwn =
                booking.studentId === currentUserId ||
                booking.instructorId === currentUserId;
              const anonymise = role === "STUDENT" && !isOwn;
              const style = STATUS_STYLES[booking.status];

              return (
                <button
                  key={booking.id}
                  onClick={() => onSelectBooking(booking)}
                  className="flex w-full items-center gap-3 border-b border-[var(--border)] px-4 py-2.5 text-left transition-colors last:border-0 hover:bg-[var(--surface)]"
                >
                  <span className="w-[86px] shrink-0 text-xs font-medium tnum">
                    {formatMinutes(booking.startMinute)}–
                    {formatMinutes(booking.endMinute)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium">
                      {anonymise
                        ? "Booked"
                        : (booking.studentName ?? booking.lessonName ?? "Booking")}
                    </span>
                    {!anonymise ? (
                      <span className="block truncate text-2xs text-[var(--muted-foreground)]">
                        {booking.lessonName ?? booking.flightType}
                        {booking.instructorName
                          ? ` · ${booking.instructorName}`
                          : ""}
                      </span>
                    ) : null}
                  </span>
                  <span
                    className={cn(
                      "shrink-0 rounded px-1.5 py-0.5 text-2xs font-medium",
                      style.bar,
                      style.text,
                    )}
                  >
                    {style.label}
                  </span>
                </button>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
