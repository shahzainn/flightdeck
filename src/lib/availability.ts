/**
 * The slot-finding engine.
 *
 * The incumbent products make you page through a calendar one day at a time
 * until you spot a gap. This does the opposite: you declare your constraints
 * once — aircraft, instructors, days of the week, time-of-day window, a date
 * range that can span months — and get back every workable slot, ranked.
 *
 * The search is pure and synchronous. Callers load the relevant bookings and
 * blocks once, hand them over, and iterate in memory; a three-month search
 * across a full fleet is a few milliseconds.
 */

import {
  addDaysISO,
  dayOfWeekForISO,
  daysBetweenISO,
  instantAt,
  isWeekend,
  snapUp,
  toZoned,
} from "./time";

/* -------------------------------------------------------------------------- */
/*                                   Types                                    */
/* -------------------------------------------------------------------------- */

export type Interval = { start: number; end: number };

export type BusyBlock = {
  /** Local-date the block starts on, for bucketing. */
  date: string;
  start: number; // minutes from local midnight
  end: number;
};

export type AircraftInput = {
  id: string;
  tailNumber: string;
  type: string;
  typeCode: string;
  hourlyRate: number;
  /** Bucketed by ISO date. */
  busyByDate: Map<string, Interval[]>;
  /** Dates on which the aircraft is entirely unavailable (maintenance). */
  groundedDates: Set<string>;
  /** Aircraft is out of service for the whole search. */
  permanentlyUnavailable: boolean;
};

export type InstructorInput = {
  id: string;
  name: string;
  /** Recurring weekly pattern: dayOfWeek -> working windows (local minutes). */
  weeklyPattern: Map<number, Interval[]>;
  busyByDate: Map<string, Interval[]>;
};

export type SearchCriteria = {
  /** Empty means "any aircraft in scope". */
  aircraftIds: string[];
  /** Type codes ("C172") as an alternative to specific tails. */
  typeCodes: string[];
  /** Empty means "any instructor"; `soloOnly` overrides. */
  instructorIds: string[];
  /** Aircraft-only booking with no instructor. */
  soloOnly: boolean;

  /** 0=Sun … 6=Sat. Empty means every day. */
  daysOfWeek: number[];
  /** Local time-of-day window the session must sit inside. */
  earliestMinute: number;
  latestMinute: number;

  dateFrom: string; // ISO
  dateTo: string; // ISO

  /**
   * Billable airborne time. The total session envelope is derived from this
   * using the school's weekday/weekend templates unless `sessionMinutes` is
   * set explicitly.
   */
  flightMinutes: number;
  /** Explicit total session length; overrides the template when set. */
  sessionMinutes?: number | null;

  maxResults: number;
};

export type SchoolConfig = {
  timezone: string;
  dayStartMinute: number;
  dayEndMinute: number;
  granularity: number;
  weekdaySessionMinutes: number;
  weekendSessionMinutes: number;
  /** Session envelope for a 60-minute flight, used to scale other lengths. */
  baseFlightMinutes: number;
};

export type Slot = {
  key: string;
  date: string;
  startMinute: number;
  endMinute: number;
  sessionMinutes: number;
  flightMinutes: number;
  aircraftId: string;
  tailNumber: string;
  aircraftType: string;
  instructorId: string | null;
  instructorName: string | null;
  startsAt: string; // ISO instant
  endsAt: string; // ISO instant
  score: number;
  /** Human-readable reasons this slot ranked where it did. */
  reasons: string[];
};

/* -------------------------------------------------------------------------- */
/*                              Session templates                             */
/* -------------------------------------------------------------------------- */

/**
 * Total session length for a given flight length on a given day.
 *
 * Schools quote sessions, not flights: a one-hour lesson blocks two hours on a
 * weekday (walk-round, brief, debrief, paperwork) but only ninety minutes at a
 * busy weekend. The non-flying overhead is treated as fixed, so a 90-minute
 * flight on a weekday takes 150 minutes rather than 180.
 */
export function sessionLengthFor(
  flightMinutes: number,
  dayOfWeek: number,
  config: SchoolConfig,
): number {
  const template = isWeekend(dayOfWeek)
    ? config.weekendSessionMinutes
    : config.weekdaySessionMinutes;
  const overhead = Math.max(0, template - config.baseFlightMinutes);
  return snapUp(flightMinutes + overhead, config.granularity);
}

/* -------------------------------------------------------------------------- */
/*                             Interval utilities                             */
/* -------------------------------------------------------------------------- */

export function overlaps(a: Interval, b: Interval): boolean {
  return a.start < b.end && b.start < a.end;
}

/** Merges overlapping/adjacent intervals into a normalised, sorted list. */
export function mergeIntervals(intervals: Interval[]): Interval[] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort((a, b) => a.start - b.start);
  const out: Interval[] = [{ ...sorted[0] }];
  for (let i = 1; i < sorted.length; i++) {
    const last = out[out.length - 1];
    const cur = sorted[i];
    if (cur.start <= last.end) {
      last.end = Math.max(last.end, cur.end);
    } else {
      out.push({ ...cur });
    }
  }
  return out;
}

/** Subtracts `busy` from `window`, returning the free gaps. */
export function freeGaps(window: Interval, busy: Interval[]): Interval[] {
  const merged = mergeIntervals(busy).filter((b) => overlaps(b, window));
  const gaps: Interval[] = [];
  let cursor = window.start;
  for (const b of merged) {
    if (b.start > cursor) gaps.push({ start: cursor, end: Math.min(b.start, window.end) });
    cursor = Math.max(cursor, b.end);
    if (cursor >= window.end) break;
  }
  if (cursor < window.end) gaps.push({ start: cursor, end: window.end });
  return gaps.filter((g) => g.end > g.start);
}

/** Intersection of two interval lists. */
export function intersectAll(a: Interval[], b: Interval[]): Interval[] {
  const out: Interval[] = [];
  for (const x of a) {
    for (const y of b) {
      const start = Math.max(x.start, y.start);
      const end = Math.min(x.end, y.end);
      if (end > start) out.push({ start, end });
    }
  }
  return mergeIntervals(out);
}

/* -------------------------------------------------------------------------- */
/*                                  Scoring                                   */
/* -------------------------------------------------------------------------- */

type ScoreContext = {
  daysFromStart: number;
  totalDays: number;
  /** Does the slot start immediately after an existing booking? */
  packsAgainstExisting: boolean;
  /** Does it leave an unusable fragment before it? */
  leavesFragment: boolean;
  instructorRank: number; // index in the user's preference order, -1 if any
  aircraftRank: number;
  startMinute: number;
  earliestMinute: number;
};

/**
 * Ranking favours, in order: slots that come soonest, slots that pack tightly
 * against existing bookings (which is what actually raises fleet utilisation),
 * and slots matching the top of the user's stated preferences.
 */
function scoreSlot(ctx: ScoreContext): { score: number; reasons: string[] } {
  const reasons: string[] = [];
  let score = 1000;

  // Soonest first — the dominant term.
  const recency = ctx.totalDays > 0 ? ctx.daysFromStart / ctx.totalDays : 0;
  score -= recency * 400;
  if (ctx.daysFromStart <= 7) reasons.push("Within the next week");

  // Packing against an existing booking avoids stranding a dead gap.
  if (ctx.packsAgainstExisting) {
    score += 120;
    reasons.push("Backs onto an existing booking");
  }
  if (ctx.leavesFragment) {
    score -= 60;
  }

  // Respect the order the user listed their preferences in.
  if (ctx.instructorRank >= 0) score -= ctx.instructorRank * 25;
  if (ctx.aircraftRank >= 0) score -= ctx.aircraftRank * 15;

  // Earlier in the permitted window reads as "the first thing available".
  score -= Math.min(120, (ctx.startMinute - ctx.earliestMinute) / 6);

  return { score, reasons };
}

/* -------------------------------------------------------------------------- */
/*                                 The search                                 */
/* -------------------------------------------------------------------------- */

export type SearchResult = {
  slots: Slot[];
  /** Total candidate slots found before the result cap was applied. */
  totalFound: number;
  daysScanned: number;
  /** Set when the search cannot possibly return anything, with the reason. */
  diagnostic: string | null;
};

export function findSlots(
  criteria: SearchCriteria,
  aircraftList: AircraftInput[],
  instructorList: InstructorInput[],
  config: SchoolConfig,
): SearchResult {
  const slots: Slot[] = [];

  // ---- Narrow the candidate fleet -----------------------------------------
  let candidateAircraft = aircraftList.filter((a) => !a.permanentlyUnavailable);
  if (criteria.aircraftIds.length > 0) {
    const set = new Set(criteria.aircraftIds);
    candidateAircraft = candidateAircraft.filter((a) => set.has(a.id));
  } else if (criteria.typeCodes.length > 0) {
    const set = new Set(criteria.typeCodes);
    candidateAircraft = candidateAircraft.filter((a) => set.has(a.typeCode));
  }

  // ---- Narrow the instructors ---------------------------------------------
  let candidateInstructors: (InstructorInput | null)[] = [];
  if (criteria.soloOnly) {
    candidateInstructors = [null];
  } else if (criteria.instructorIds.length > 0) {
    const order = new Map(criteria.instructorIds.map((id, i) => [id, i]));
    candidateInstructors = instructorList
      .filter((i) => order.has(i.id))
      .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  } else {
    candidateInstructors = instructorList;
  }

  if (candidateAircraft.length === 0) {
    return {
      slots: [],
      totalFound: 0,
      daysScanned: 0,
      diagnostic: "No aircraft match the selected filters.",
    };
  }
  if (candidateInstructors.length === 0) {
    return {
      slots: [],
      totalFound: 0,
      daysScanned: 0,
      diagnostic: "No instructors match the selected filters.",
    };
  }

  const aircraftRankOf = new Map(criteria.aircraftIds.map((id, i) => [id, i]));
  const instructorRankOf = new Map(
    criteria.instructorIds.map((id, i) => [id, i]),
  );

  const totalDays = Math.max(
    0,
    daysBetweenISO(criteria.dateFrom, criteria.dateTo),
  );
  const allowedDays =
    criteria.daysOfWeek.length > 0 ? new Set(criteria.daysOfWeek) : null;

  let daysScanned = 0;

  // ---- Walk the date range -------------------------------------------------
  for (let offset = 0; offset <= totalDays; offset++) {
    const date = addDaysISO(criteria.dateFrom, offset);
    const dow = dayOfWeekForISO(date);
    if (allowedDays && !allowedDays.has(dow)) continue;
    daysScanned++;

    const sessionMinutes =
      criteria.sessionMinutes && criteria.sessionMinutes > 0
        ? criteria.sessionMinutes
        : sessionLengthFor(criteria.flightMinutes, dow, config);

    // The day's searchable window: school hours ∩ the user's time preference.
    const windowStart = Math.max(criteria.earliestMinute, config.dayStartMinute);
    const windowEnd = Math.min(criteria.latestMinute, config.dayEndMinute);
    if (windowEnd - windowStart < sessionMinutes) continue;
    const dayWindow: Interval = { start: windowStart, end: windowEnd };

    for (const ac of candidateAircraft) {
      if (ac.groundedDates.has(date)) continue;

      const acBusy = ac.busyByDate.get(date) ?? [];
      const acFree = freeGaps(dayWindow, acBusy);
      if (acFree.length === 0) continue;

      for (const instructor of candidateInstructors) {
        let combinedFree: Interval[];

        if (instructor === null) {
          combinedFree = acFree;
        } else {
          const pattern = instructor.weeklyPattern.get(dow);
          if (!pattern || pattern.length === 0) continue; // not working that day

          const instrBusy = instructor.busyByDate.get(date) ?? [];
          // Working hours minus their commitments.
          const instrFree: Interval[] = [];
          for (const w of pattern) {
            const clipped = {
              start: Math.max(w.start, dayWindow.start),
              end: Math.min(w.end, dayWindow.end),
            };
            if (clipped.end - clipped.start >= sessionMinutes) {
              instrFree.push(...freeGaps(clipped, instrBusy));
            }
          }
          if (instrFree.length === 0) continue;
          combinedFree = intersectAll(acFree, instrFree);
        }

        for (const gap of combinedFree) {
          if (gap.end - gap.start < sessionMinutes) continue;

          // Candidate starts inside this gap, on the granularity grid.
          const firstStart = snapUp(gap.start, config.granularity);
          const lastStart = gap.end - sessionMinutes;

          const starts = pickStarts(
            firstStart,
            lastStart,
            config.granularity,
            gap,
            acBusy,
          );

          for (const startMinute of starts) {
            const endMinute = startMinute + sessionMinutes;

            const packsAgainstExisting = acBusy.some(
              (b) => Math.abs(b.end - startMinute) <= config.granularity,
            );
            const leadingFragment = startMinute - gap.start;
            const leavesFragment =
              leadingFragment > 0 && leadingFragment < sessionMinutes;

            const { score, reasons } = scoreSlot({
              daysFromStart: offset,
              totalDays,
              packsAgainstExisting,
              leavesFragment,
              instructorRank: instructor
                ? (instructorRankOf.get(instructor.id) ?? -1)
                : -1,
              aircraftRank: aircraftRankOf.get(ac.id) ?? -1,
              startMinute,
              earliestMinute: windowStart,
            });

            const startsAt = instantAt(date, startMinute, config.timezone);
            const endsAt = instantAt(date, endMinute, config.timezone);

            slots.push({
              key: `${date}-${ac.id}-${instructor?.id ?? "solo"}-${startMinute}`,
              date,
              startMinute,
              endMinute,
              sessionMinutes,
              flightMinutes: criteria.flightMinutes,
              aircraftId: ac.id,
              tailNumber: ac.tailNumber,
              aircraftType: ac.type,
              instructorId: instructor?.id ?? null,
              instructorName: instructor?.name ?? null,
              startsAt: startsAt.toISOString(),
              endsAt: endsAt.toISOString(),
              score,
              reasons,
            });
          }
        }
      }
    }
  }

  const totalFound = slots.length;
  slots.sort(
    (a, b) =>
      b.score - a.score ||
      a.date.localeCompare(b.date) ||
      a.startMinute - b.startMinute,
  );

  return {
    slots: slots.slice(0, criteria.maxResults),
    totalFound,
    daysScanned,
    diagnostic: null,
  };
}

/**
 * Chooses which start times inside a free gap are worth offering.
 *
 * Stepping blindly every 15 minutes turns a four-hour gap into a dozen
 * near-identical rows, which is noise. The useful starts are: the very start
 * of the gap (packs tight against whatever precedes it), the latest start that
 * still fits (packs tight against whatever follows), and the round hours in
 * between — which is how people actually think about booking a lesson.
 */
function pickStarts(
  firstStart: number,
  lastStart: number,
  granularity: number,
  gap: Interval,
  busy: Interval[],
): number[] {
  if (lastStart < firstStart) return [];

  const picks = new Set<number>();
  picks.add(firstStart);
  picks.add(Math.floor(lastStart / granularity) * granularity);

  // Round-hour starts read as the natural options.
  for (let m = snapUp(firstStart, 60); m <= lastStart; m += 60) {
    picks.add(m);
    if (picks.size > 6) break;
  }

  // A start that butts directly onto an existing booking is a utilisation win.
  for (const b of busy) {
    if (b.end >= firstStart && b.end <= lastStart) {
      picks.add(snapUp(b.end, granularity));
    }
  }

  return [...picks]
    .filter((m) => m >= firstStart && m <= lastStart && m >= gap.start)
    .sort((a, b) => a - b)
    .slice(0, 8);
}

/* -------------------------------------------------------------------------- */
/*                            Conflict validation                             */
/* -------------------------------------------------------------------------- */

export type ConflictCheck = {
  ok: boolean;
  conflicts: string[];
};

export type ExistingBooking = {
  id: string;
  aircraftId: string;
  instructorId: string | null;
  studentId: string | null;
  startTime: Date;
  endTime: Date;
};

/**
 * Authoritative pre-write check. The slot search narrows the field; this runs
 * again at booking time against fresh rows, because anything can be taken in
 * the seconds between a student picking a slot and submitting it.
 */
export function checkConflicts(params: {
  start: Date;
  end: Date;
  aircraftId: string;
  instructorId: string | null;
  studentId: string | null;
  existing: ExistingBooking[];
  aircraftBlocks: { startTime: Date; endTime: Date; reason: string }[];
  instructorUnavailability: {
    startTime: Date;
    endTime: Date;
    reason: string | null;
  }[];
  instructorPattern: Map<number, Interval[]> | null;
  aircraftStatus: string;
  timezone: string;
  ignoreBookingId?: string;
}): ConflictCheck {
  const conflicts: string[] = [];
  const s = params.start.getTime();
  const e = params.end.getTime();

  if (e <= s) conflicts.push("The end time must be after the start time.");

  if (params.aircraftStatus !== "AIRWORTHY") {
    conflicts.push(
      params.aircraftStatus === "MAINTENANCE"
        ? "This aircraft is in maintenance."
        : "This aircraft is grounded.",
    );
  }

  for (const b of params.existing) {
    if (params.ignoreBookingId && b.id === params.ignoreBookingId) continue;
    const bs = b.startTime.getTime();
    const be = b.endTime.getTime();
    if (!(s < be && bs < e)) continue;

    if (b.aircraftId === params.aircraftId) {
      conflicts.push("That aircraft is already booked for this time.");
    }
    if (
      params.instructorId &&
      b.instructorId &&
      b.instructorId === params.instructorId
    ) {
      conflicts.push("That instructor is already booked for this time.");
    }
    if (params.studentId && b.studentId && b.studentId === params.studentId) {
      conflicts.push("This student already has a booking at this time.");
    }
  }

  for (const block of params.aircraftBlocks) {
    if (s < block.endTime.getTime() && block.startTime.getTime() < e) {
      conflicts.push(`Aircraft unavailable: ${block.reason}.`);
    }
  }

  for (const u of params.instructorUnavailability) {
    if (s < u.endTime.getTime() && u.startTime.getTime() < e) {
      conflicts.push(
        `Instructor unavailable${u.reason ? `: ${u.reason}` : ""}.`,
      );
    }
  }

  // The session must sit inside the instructor's declared working pattern.
  if (params.instructorId && params.instructorPattern) {
    const zs = toZoned(params.start, params.timezone);
    const ze = toZoned(params.end, params.timezone);
    const windows = params.instructorPattern.get(zs.dayOfWeek) ?? [];
    const endMinute = ze.minutes === 0 ? 1440 : ze.minutes;
    const inside = windows.some(
      (w) => zs.minutes >= w.start && endMinute <= w.end,
    );
    if (!inside) {
      conflicts.push("That falls outside the instructor's working hours.");
    }
  }

  return { ok: conflicts.length === 0, conflicts: [...new Set(conflicts)] };
}
