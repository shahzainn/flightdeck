"use server";

import { z } from "zod";
import { requireUser } from "@/lib/rbac";
import { findSlots, sessionLengthFor, type Slot } from "@/lib/availability";
import { getSettings, loadSearchInputs, toSchoolConfig } from "@/lib/queries";
import { addDaysISO, daysBetweenISO, isoDateInZone } from "@/lib/time";

const schema = z.object({
  aircraftIds: z.array(z.string()).default([]),
  typeCodes: z.array(z.string()).default([]),
  instructorIds: z.array(z.string()).default([]),
  soloOnly: z.boolean().default(false),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).default([]),
  earliestMinute: z.number().int().min(0).max(1440).default(0),
  latestMinute: z.number().int().min(0).max(1440).default(1440),
  dateFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dateTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  flightMinutes: z.number().int().min(15).max(480).default(60),
  /** null = derive from the school's weekday/weekend session templates */
  sessionMinutes: z.number().int().min(15).max(720).nullable().default(null),
});

export type SearchInput = z.input<typeof schema>;

export type SearchResponse = {
  ok: boolean;
  slots: Slot[];
  totalFound: number;
  daysScanned: number;
  elapsedMs: number;
  message: string | null;
  /** Session length the templates produced, for display. */
  weekdaySession: number;
  weekendSession: number;
};

/** Hard ceiling on the range so a stray input can't scan a decade. */
const MAX_RANGE_DAYS = 366;

export async function searchSlots(input: unknown): Promise<SearchResponse> {
  const user = await requireUser();
  const parsed = schema.safeParse(input);

  const settings = await getSettings();
  const config = toSchoolConfig(settings);

  const empty = (message: string): SearchResponse => ({
    ok: false,
    slots: [],
    totalFound: 0,
    daysScanned: 0,
    elapsedMs: 0,
    message,
    weekdaySession: settings.weekdaySessionMinutes,
    weekendSession: settings.weekendSessionMinutes,
  });

  if (!parsed.success) return empty("Check the search criteria and try again.");

  const criteria = parsed.data;
  const todayISO = isoDateInZone(new Date(), settings.timezone);

  // Never offer slots in the past.
  const dateFrom =
    criteria.dateFrom < todayISO ? todayISO : criteria.dateFrom;
  let dateTo = criteria.dateTo;

  if (dateTo < dateFrom) return empty("The end date falls before the start date.");
  if (daysBetweenISO(dateFrom, dateTo) > MAX_RANGE_DAYS) {
    dateTo = addDaysISO(dateFrom, MAX_RANGE_DAYS);
  }
  if (criteria.latestMinute <= criteria.earliestMinute) {
    return empty("The latest time must be after the earliest time.");
  }

  const started = performance.now();

  const inputs = await loadSearchInputs(dateFrom, dateTo, settings, {
    // A student should never be offered a slot that clashes with their own.
    studentId: user.role === "STUDENT" ? user.id : null,
  });

  // Fold the student's own commitments into every aircraft's busy map so no
  // returned slot can double-book the person doing the searching.
  if (user.role === "STUDENT" && inputs.studentBusy.size > 0) {
    for (const ac of inputs.aircraft) {
      for (const [date, intervals] of inputs.studentBusy) {
        const list = ac.busyByDate.get(date) ?? [];
        ac.busyByDate.set(date, [...list, ...intervals]);
      }
    }
  }

  const result = findSlots(
    {
      aircraftIds: criteria.aircraftIds,
      typeCodes: criteria.typeCodes,
      instructorIds: criteria.instructorIds,
      soloOnly: criteria.soloOnly,
      daysOfWeek: criteria.daysOfWeek,
      earliestMinute: criteria.earliestMinute,
      latestMinute: criteria.latestMinute,
      dateFrom,
      dateTo,
      flightMinutes: criteria.flightMinutes,
      sessionMinutes: criteria.sessionMinutes,
      maxResults: 300,
    },
    inputs.aircraft,
    inputs.instructors,
    config,
  );

  const elapsedMs = performance.now() - started;

  return {
    ok: true,
    slots: result.slots,
    totalFound: result.totalFound,
    daysScanned: result.daysScanned,
    elapsedMs,
    message: result.diagnostic,
    weekdaySession: sessionLengthFor(criteria.flightMinutes, 2, config),
    weekendSession: sessionLengthFor(criteria.flightMinutes, 6, config),
  };
}
