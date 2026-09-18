import { and, eq, gte, lte, inArray, ne, asc, sql } from "drizzle-orm";
import { db } from "@/db";
import * as t from "@/db/schema";
import type { SchoolSettings } from "@/db/schema";
import {
  endOfDayInZone,
  instantAt,
  isoDateInZone,
  startOfDayInZone,
  toZoned,
} from "./time";
import type {
  AircraftInput,
  InstructorInput,
  Interval,
  SchoolConfig,
} from "./availability";
import { num } from "./utils";

/** Statuses that occupy a slot on the timeline. */
export const ACTIVE_BOOKING_STATUSES = [
  "REQUESTED",
  "CONFIRMED",
  "COMPLETED",
] as const;

export async function getSettings(): Promise<SchoolSettings> {
  const [row] = await db.select().from(t.schoolSettings).limit(1);
  if (row) return row;

  const [created] = await db
    .insert(t.schoolSettings)
    .values({ name: "Flight School" })
    .returning();
  return created;
}

export function toSchoolConfig(settings: SchoolSettings): SchoolConfig {
  return {
    timezone: settings.timezone,
    dayStartMinute: settings.dayStartMinute,
    dayEndMinute: settings.dayEndMinute,
    granularity: settings.slotGranularity,
    weekdaySessionMinutes: settings.weekdaySessionMinutes,
    weekendSessionMinutes: settings.weekendSessionMinutes,
    baseFlightMinutes: 60,
  };
}

export async function getAircraft(includeInactive = false) {
  return db
    .select()
    .from(t.aircraft)
    .where(includeInactive ? undefined : eq(t.aircraft.active, true))
    .orderBy(asc(t.aircraft.tailNumber));
}

export async function getInstructors() {
  return db
    .select()
    .from(t.users)
    .where(and(eq(t.users.role, "INSTRUCTOR"), eq(t.users.active, true)))
    .orderBy(asc(t.users.firstName));
}

export async function getStudents() {
  return db
    .select()
    .from(t.users)
    .where(eq(t.users.role, "STUDENT"))
    .orderBy(asc(t.users.firstName));
}

export async function getUserById(id: string) {
  const [row] = await db.select().from(t.users).where(eq(t.users.id, id)).limit(1);
  return row ?? null;
}

/* -------------------------------------------------------------------------- */
/*                              Timeline loading                              */
/* -------------------------------------------------------------------------- */

export type TimelineBooking = {
  id: string;
  aircraftId: string;
  instructorId: string | null;
  studentId: string | null;
  startTime: Date;
  endTime: Date;
  startMinute: number;
  endMinute: number;
  status: t.BookingStatus;
  flightType: t.FlightType;
  flightMinutes: number;
  lessonName: string | null;
  notes: string | null;
  instructorName: string | null;
  studentName: string | null;
  tailNumber: string;
};

export type TimelineBlock = {
  id: string;
  aircraftId: string;
  startMinute: number;
  endMinute: number;
  reason: string;
};

/** Everything needed to render one day of the timeline. */
export async function getDaySchedule(isoDate: string, settings: SchoolSettings) {
  const dayStart = startOfDayInZone(isoDate, settings.timezone);
  const dayEnd = endOfDayInZone(isoDate, settings.timezone);

  const instructorAlias = t.users;

  const rows = await db
    .select({
      booking: t.bookings,
      tailNumber: t.aircraft.tailNumber,
    })
    .from(t.bookings)
    .innerJoin(t.aircraft, eq(t.bookings.aircraftId, t.aircraft.id))
    .where(
      and(
        gte(t.bookings.startTime, dayStart),
        lte(t.bookings.startTime, dayEnd),
        ne(t.bookings.status, "CANCELLED"),
        ne(t.bookings.status, "DENIED"),
      ),
    )
    .orderBy(asc(t.bookings.startTime));

  const people = await db.select().from(instructorAlias);
  const nameOf = new Map(
    people.map((p) => [p.id, `${p.firstName} ${p.lastName}`]),
  );

  const bookings: TimelineBooking[] = rows.map(({ booking, tailNumber }) => ({
    id: booking.id,
    aircraftId: booking.aircraftId,
    instructorId: booking.instructorId,
    studentId: booking.studentId,
    startTime: booking.startTime,
    endTime: booking.endTime,
    startMinute: toZoned(booking.startTime, settings.timezone).minutes,
    endMinute: minutesFromDayStart(booking.endTime, isoDate, settings.timezone),
    status: booking.status,
    flightType: booking.flightType,
    flightMinutes: booking.flightMinutes,
    lessonName: booking.lessonName,
    notes: booking.notes,
    instructorName: booking.instructorId
      ? (nameOf.get(booking.instructorId) ?? null)
      : null,
    studentName: booking.studentId
      ? (nameOf.get(booking.studentId) ?? null)
      : null,
    tailNumber,
  }));

  const blockRows = await db
    .select()
    .from(t.aircraftBlocks)
    .where(
      and(
        lte(t.aircraftBlocks.startTime, dayEnd),
        gte(t.aircraftBlocks.endTime, dayStart),
      ),
    );

  const blocks: TimelineBlock[] = blockRows.map((b) => ({
    id: b.id,
    aircraftId: b.aircraftId,
    startMinute: Math.max(
      0,
      b.startTime < dayStart ? 0 : toZoned(b.startTime, settings.timezone).minutes,
    ),
    endMinute:
      b.endTime > dayEnd
        ? 1440
        : minutesFromDayStart(b.endTime, isoDate, settings.timezone),
    reason: b.reason,
  }));

  return { bookings, blocks };
}

/**
 * Strips identifying detail from bookings that aren't the viewer's own.
 *
 * Hiding names at render time is not enough — anything handed to a client
 * component is serialised into the payload and readable in devtools. Students
 * are told a slot is occupied and nothing more, so the redaction has to happen
 * before the data leaves the server.
 */
export function redactBookingsForStudent(
  bookings: TimelineBooking[],
  studentId: string,
): TimelineBooking[] {
  return bookings.map((b) => {
    if (b.studentId === studentId || b.instructorId === studentId) return b;
    return {
      ...b,
      studentId: null,
      instructorId: null,
      studentName: null,
      instructorName: null,
      lessonName: null,
      notes: null,
    };
  });
}

/**
 * Minutes from the start of `isoDate` — values past midnight clamp to 1440 so
 * a session that runs over the day boundary still renders as a full bar.
 */
function minutesFromDayStart(
  instant: Date,
  isoDate: string,
  timezone: string,
): number {
  const date = isoDateInZone(instant, timezone);
  if (date > isoDate) return 1440;
  if (date < isoDate) return 0;
  const m = toZoned(instant, timezone).minutes;
  return m === 0 ? 1440 : m;
}

/* -------------------------------------------------------------------------- */
/*                          Availability search inputs                        */
/* -------------------------------------------------------------------------- */

function bucket(
  map: Map<string, Interval[]>,
  date: string,
  interval: Interval,
) {
  const list = map.get(date);
  if (list) list.push(interval);
  else map.set(date, [interval]);
}

/**
 * Splits an instant range into per-local-day minute intervals, so a booking
 * that straddles midnight busies both days correctly.
 */
function spread(
  map: Map<string, Interval[]>,
  start: Date,
  end: Date,
  timezone: string,
) {
  const startDate = isoDateInZone(start, timezone);
  const endDate = isoDateInZone(end, timezone);
  const startMin = toZoned(start, timezone).minutes;
  const endMin = toZoned(end, timezone).minutes;

  if (startDate === endDate) {
    bucket(map, startDate, { start: startMin, end: endMin === 0 ? 1440 : endMin });
    return;
  }

  bucket(map, startDate, { start: startMin, end: 1440 });
  let cursor = startDate;
  // Fill any whole days in between, then the trailing partial day.
  for (let guard = 0; guard < 90; guard++) {
    const next = new Date(
      Date.UTC(
        Number(cursor.slice(0, 4)),
        Number(cursor.slice(5, 7)) - 1,
        Number(cursor.slice(8, 10)) + 1,
      ),
    );
    cursor = next.toISOString().slice(0, 10);
    if (cursor >= endDate) break;
    bucket(map, cursor, { start: 0, end: 1440 });
  }
  if (endMin > 0) bucket(map, endDate, { start: 0, end: endMin });
}

/**
 * Loads every booking, block and unavailability window in the search range and
 * shapes it into the in-memory form the engine expects. One round trip per
 * table, regardless of how long the range is.
 */
export async function loadSearchInputs(
  dateFrom: string,
  dateTo: string,
  settings: SchoolSettings,
  options: { studentId?: string | null } = {},
): Promise<{
  aircraft: AircraftInput[];
  instructors: InstructorInput[];
  studentBusy: Map<string, Interval[]>;
}> {
  const tz = settings.timezone;
  const rangeStart = startOfDayInZone(dateFrom, tz);
  const rangeEnd = endOfDayInZone(dateTo, tz);

  const [aircraftRows, instructorRows, bookingRows, blockRows, availRows, unavailRows] =
    await Promise.all([
      db
        .select()
        .from(t.aircraft)
        .where(eq(t.aircraft.active, true))
        .orderBy(asc(t.aircraft.tailNumber)),
      db
        .select()
        .from(t.users)
        .where(and(eq(t.users.role, "INSTRUCTOR"), eq(t.users.active, true)))
        .orderBy(asc(t.users.firstName)),
      db
        .select()
        .from(t.bookings)
        .where(
          and(
            lte(t.bookings.startTime, rangeEnd),
            gte(t.bookings.endTime, rangeStart),
            inArray(t.bookings.status, [...ACTIVE_BOOKING_STATUSES]),
          ),
        ),
      db
        .select()
        .from(t.aircraftBlocks)
        .where(
          and(
            lte(t.aircraftBlocks.startTime, rangeEnd),
            gte(t.aircraftBlocks.endTime, rangeStart),
          ),
        ),
      db.select().from(t.instructorAvailability),
      db
        .select()
        .from(t.instructorUnavailability)
        .where(
          and(
            lte(t.instructorUnavailability.startTime, rangeEnd),
            gte(t.instructorUnavailability.endTime, rangeStart),
          ),
        ),
    ]);

  const aircraftBusy = new Map<string, Map<string, Interval[]>>();
  const groundedDates = new Map<string, Set<string>>();
  const instructorBusy = new Map<string, Map<string, Interval[]>>();
  const studentBusy = new Map<string, Interval[]>();

  for (const a of aircraftRows) {
    aircraftBusy.set(a.id, new Map());
    groundedDates.set(a.id, new Set());
  }
  for (const i of instructorRows) instructorBusy.set(i.id, new Map());

  for (const b of bookingRows) {
    const acMap = aircraftBusy.get(b.aircraftId);
    if (acMap) spread(acMap, b.startTime, b.endTime, tz);

    if (b.instructorId) {
      const inMap = instructorBusy.get(b.instructorId);
      if (inMap) spread(inMap, b.startTime, b.endTime, tz);
    }

    if (options.studentId && b.studentId === options.studentId) {
      spread(studentBusy, b.startTime, b.endTime, tz);
    }
  }

  // Aircraft blocks busy the aircraft the same way a booking does.
  for (const block of blockRows) {
    const acMap = aircraftBusy.get(block.aircraftId);
    if (acMap) spread(acMap, block.startTime, block.endTime, tz);
  }

  for (const u of unavailRows) {
    const inMap = instructorBusy.get(u.instructorId);
    if (inMap) spread(inMap, u.startTime, u.endTime, tz);
  }

  const patterns = new Map<string, Map<number, Interval[]>>();
  for (const row of availRows) {
    let byDay = patterns.get(row.instructorId);
    if (!byDay) {
      byDay = new Map();
      patterns.set(row.instructorId, byDay);
    }
    const list = byDay.get(row.dayOfWeek) ?? [];
    list.push({ start: row.startMinute, end: row.endMinute });
    byDay.set(row.dayOfWeek, list);
  }

  const aircraft: AircraftInput[] = aircraftRows.map((a) => ({
    id: a.id,
    tailNumber: a.tailNumber,
    type: a.type,
    typeCode: a.typeCode,
    hourlyRate: num(a.hourlyRate),
    busyByDate: aircraftBusy.get(a.id) ?? new Map(),
    groundedDates: groundedDates.get(a.id) ?? new Set(),
    permanentlyUnavailable: a.status !== "AIRWORTHY",
  }));

  const instructors: InstructorInput[] = instructorRows.map((i) => ({
    id: i.id,
    name: `${i.firstName} ${i.lastName}`,
    weeklyPattern: patterns.get(i.id) ?? new Map(),
    busyByDate: instructorBusy.get(i.id) ?? new Map(),
  }));

  return { aircraft, instructors, studentBusy };
}

/* -------------------------------------------------------------------------- */
/*                             Conflict validation                            */
/* -------------------------------------------------------------------------- */

/** Fresh rows for the authoritative pre-write conflict check. */
export async function loadConflictInputs(
  start: Date,
  end: Date,
  aircraftId: string,
  instructorId: string | null,
) {
  const [existing, blocks, unavailability, availability, ac] = await Promise.all([
    db
      .select({
        id: t.bookings.id,
        aircraftId: t.bookings.aircraftId,
        instructorId: t.bookings.instructorId,
        studentId: t.bookings.studentId,
        startTime: t.bookings.startTime,
        endTime: t.bookings.endTime,
      })
      .from(t.bookings)
      .where(
        and(
          lte(t.bookings.startTime, end),
          gte(t.bookings.endTime, start),
          inArray(t.bookings.status, [...ACTIVE_BOOKING_STATUSES]),
        ),
      ),
    db
      .select()
      .from(t.aircraftBlocks)
      .where(
        and(
          eq(t.aircraftBlocks.aircraftId, aircraftId),
          lte(t.aircraftBlocks.startTime, end),
          gte(t.aircraftBlocks.endTime, start),
        ),
      ),
    instructorId
      ? db
          .select()
          .from(t.instructorUnavailability)
          .where(
            and(
              eq(t.instructorUnavailability.instructorId, instructorId),
              lte(t.instructorUnavailability.startTime, end),
              gte(t.instructorUnavailability.endTime, start),
            ),
          )
      : Promise.resolve([]),
    instructorId
      ? db
          .select()
          .from(t.instructorAvailability)
          .where(eq(t.instructorAvailability.instructorId, instructorId))
      : Promise.resolve([]),
    db.select().from(t.aircraft).where(eq(t.aircraft.id, aircraftId)).limit(1),
  ]);

  const pattern = instructorId ? new Map<number, Interval[]>() : null;
  if (pattern) {
    for (const row of availability) {
      const list = pattern.get(row.dayOfWeek) ?? [];
      list.push({ start: row.startMinute, end: row.endMinute });
      pattern.set(row.dayOfWeek, list);
    }
  }

  return {
    existing,
    blocks: blocks.map((b) => ({
      startTime: b.startTime,
      endTime: b.endTime,
      reason: b.reason,
    })),
    unavailability: unavailability.map((u) => ({
      startTime: u.startTime,
      endTime: u.endTime,
      reason: u.reason,
    })),
    pattern,
    aircraftStatus: ac[0]?.status ?? "GROUNDED",
  };
}

/* -------------------------------------------------------------------------- */
/*                            Dashboard aggregates                            */
/* -------------------------------------------------------------------------- */

export type MaintenanceForecast = {
  aircraftId: string;
  tailNumber: string;
  type: string;
  status: t.AircraftStatus;
  totalHours: number;
  dueAt: number | null;
  hoursRemaining: number | null;
  nextCheckLabel: string | null;
  dueDate: string | null;
  /** Mean airborne hours per day over the trailing four weeks. */
  dailyBurn: number;
  /** Projected calendar days until the hour limit is reached. */
  daysRemaining: number | null;
  projectedDate: string | null;
  severity: "ok" | "warning" | "critical";
  /** Hours already committed by confirmed future bookings. */
  scheduledHours: number;
};

/**
 * Projects when each aircraft reaches its next check.
 *
 * The burn rate comes from actual completed flying over the trailing four
 * weeks, then future confirmed bookings are counted against the remaining
 * hours — so an aircraft with a full order book is flagged earlier than one
 * sitting idle, which is the case the schools actually get caught out by.
 */
export async function getMaintenanceForecast(
  settings: SchoolSettings,
): Promise<MaintenanceForecast[]> {
  const now = new Date();
  const todayISO = isoDateInZone(now, settings.timezone);
  const fourWeeksAgo = instantAt(
    addDays(todayISO, -28),
    0,
    settings.timezone,
  );

  const [aircraftRows, recent, upcoming] = await Promise.all([
    db
      .select()
      .from(t.aircraft)
      .where(eq(t.aircraft.active, true))
      .orderBy(asc(t.aircraft.tailNumber)),
    db
      .select({
        aircraftId: t.bookings.aircraftId,
        flightMinutes: t.bookings.flightMinutes,
      })
      .from(t.bookings)
      .where(
        and(
          eq(t.bookings.status, "COMPLETED"),
          gte(t.bookings.startTime, fourWeeksAgo),
        ),
      ),
    db
      .select({
        aircraftId: t.bookings.aircraftId,
        flightMinutes: t.bookings.flightMinutes,
      })
      .from(t.bookings)
      .where(
        and(
          eq(t.bookings.status, "CONFIRMED"),
          gte(t.bookings.startTime, now),
        ),
      ),
  ]);

  const flownMinutes = new Map<string, number>();
  for (const r of recent) {
    flownMinutes.set(
      r.aircraftId,
      (flownMinutes.get(r.aircraftId) ?? 0) + r.flightMinutes,
    );
  }

  const committedMinutes = new Map<string, number>();
  for (const r of upcoming) {
    committedMinutes.set(
      r.aircraftId,
      (committedMinutes.get(r.aircraftId) ?? 0) + r.flightMinutes,
    );
  }

  const warnAt = num(settings.maintenanceWarningHours, 10);

  return aircraftRows.map((a) => {
    const totalHours = num(a.totalHours);
    const dueAt = a.maintenanceDueAt ? num(a.maintenanceDueAt) : null;
    const hoursRemaining = dueAt === null ? null : dueAt - totalHours;
    const dailyBurn = (flownMinutes.get(a.id) ?? 0) / 60 / 28;
    const scheduledHours = (committedMinutes.get(a.id) ?? 0) / 60;

    let daysRemaining: number | null = null;
    if (hoursRemaining !== null && dailyBurn > 0.01) {
      daysRemaining = Math.max(0, Math.floor(hoursRemaining / dailyBurn));
    }

    let severity: MaintenanceForecast["severity"] = "ok";
    if (a.status !== "AIRWORTHY") {
      severity = "critical";
    } else if (hoursRemaining !== null) {
      if (hoursRemaining <= 0) severity = "critical";
      else if (hoursRemaining <= warnAt || scheduledHours >= hoursRemaining)
        severity = "warning";
      if (daysRemaining !== null && daysRemaining <= 7) severity = "warning";
      if (daysRemaining !== null && daysRemaining <= 2) severity = "critical";
    }

    return {
      aircraftId: a.id,
      tailNumber: a.tailNumber,
      type: a.type,
      status: a.status,
      totalHours,
      dueAt,
      hoursRemaining,
      nextCheckLabel: a.nextCheckLabel,
      dueDate: a.maintenanceDueDate,
      dailyBurn,
      daysRemaining,
      projectedDate:
        daysRemaining === null ? null : addDays(todayISO, daysRemaining),
      severity,
      scheduledHours,
    };
  });
}

function addDays(iso: string, days: number): string {
  const d = new Date(
    Date.UTC(
      Number(iso.slice(0, 4)),
      Number(iso.slice(5, 7)) - 1,
      Number(iso.slice(8, 10)) + days,
    ),
  );
  return d.toISOString().slice(0, 10);
}

/** True number of outstanding requests, independent of any display limit. */
export async function getPendingRequestCount(): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(t.bookings)
    .where(eq(t.bookings.status, "REQUESTED"));
  return row?.count ?? 0;
}

export async function getPendingRequests(limit = 20) {
  const rows = await db
    .select({
      booking: t.bookings,
      tailNumber: t.aircraft.tailNumber,
      aircraftType: t.aircraft.type,
    })
    .from(t.bookings)
    .innerJoin(t.aircraft, eq(t.bookings.aircraftId, t.aircraft.id))
    .where(eq(t.bookings.status, "REQUESTED"))
    .orderBy(asc(t.bookings.startTime))
    .limit(limit);

  const people = await db.select().from(t.users);
  const nameOf = new Map(
    people.map((p) => [p.id, `${p.firstName} ${p.lastName}`]),
  );

  return rows.map(({ booking, tailNumber, aircraftType }) => ({
    ...booking,
    tailNumber,
    aircraftType,
    instructorName: booking.instructorId
      ? (nameOf.get(booking.instructorId) ?? null)
      : null,
    studentName: booking.studentId
      ? (nameOf.get(booking.studentId) ?? null)
      : null,
  }));
}

export async function getRevenueSummary(settings: SchoolSettings) {
  const todayISO = isoDateInZone(new Date(), settings.timezone);
  const monthStart = `${todayISO.slice(0, 7)}-01`;

  const rows = await db.select().from(t.invoices);

  let monthTotal = 0;
  let outstanding = 0;
  let overdue = 0;
  let paidThisMonth = 0;

  for (const inv of rows) {
    const amount = num(inv.amount);
    if (inv.status === "VOID") continue;
    if (inv.issuedDate >= monthStart) monthTotal += amount;
    if (inv.status === "SENT" || inv.status === "OVERDUE") outstanding += amount;
    if (inv.status === "OVERDUE" || (inv.status === "SENT" && inv.dueDate < todayISO)) {
      overdue += amount;
    }
    if (inv.status === "PAID" && (inv.paidDate ?? "") >= monthStart) {
      paidThisMonth += amount;
    }
  }

  return { monthTotal, outstanding, overdue, paidThisMonth, count: rows.length };
}

/** Aggregate flying hours and lesson counts for one student. */
export async function getStudentSummary(studentId: string) {
  const rows = await db
    .select({
      status: t.bookings.status,
      flightMinutes: t.bookings.flightMinutes,
      flightType: t.bookings.flightType,
      instructorId: t.bookings.instructorId,
      startTime: t.bookings.startTime,
    })
    .from(t.bookings)
    .where(eq(t.bookings.studentId, studentId));

  let totalMinutes = 0;
  let soloMinutes = 0;
  let dualMinutes = 0;
  let completedLessons = 0;
  let upcoming = 0;
  const now = Date.now();

  for (const r of rows) {
    if (r.status === "COMPLETED") {
      totalMinutes += r.flightMinutes;
      completedLessons++;
      if (r.flightType === "SOLO" || !r.instructorId) soloMinutes += r.flightMinutes;
      else dualMinutes += r.flightMinutes;
    }
    if (
      (r.status === "CONFIRMED" || r.status === "REQUESTED") &&
      r.startTime.getTime() > now
    ) {
      upcoming++;
    }
  }

  const progress = await db
    .select({
      completed: t.studentProgress.completed,
    })
    .from(t.studentProgress)
    .where(eq(t.studentProgress.studentId, studentId));

  const exercisesDone = progress.filter((p) => p.completed).length;

  return {
    totalHours: totalMinutes / 60,
    soloHours: soloMinutes / 60,
    dualHours: dualMinutes / 60,
    completedLessons,
    upcoming,
    exercisesDone,
    exercisesTotal: progress.length,
  };
}
