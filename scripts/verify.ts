/**
 * Exercises the availability engine against the seeded dataset and asserts the
 * invariants that matter: results never collide with existing bookings, never
 * fall outside an instructor's working pattern, and always honour the caller's
 * stated constraints.
 */
import "dotenv/config";
import { getDb } from "../src/db/client";
import * as t from "../src/db/schema";
import { eq, inArray } from "drizzle-orm";
import { findSlots, sessionLengthFor } from "../src/lib/availability";
import type {
  AircraftInput,
  InstructorInput,
  Interval,
  SchoolConfig,
} from "../src/lib/availability";
import {
  addDaysISO,
  dayOfWeekForISO,
  formatMinutes,
  isoDateInZone,
  toZoned,
  instantAt,
} from "../src/lib/time";

let failures = 0;
function check(name: string, condition: boolean, detail = "") {
  if (condition) {
    console.log(`  ✓ ${name}`);
  } else {
    failures++;
    console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function main() {
  const db = getDb();
  const [settings] = await db.select().from(t.schoolSettings).limit(1);
  const tz = settings.timezone;
  const today = isoDateInZone(new Date(), tz);
  const dateTo = addDaysISO(today, 90);

  const config: SchoolConfig = {
    timezone: tz,
    dayStartMinute: settings.dayStartMinute,
    dayEndMinute: settings.dayEndMinute,
    granularity: settings.slotGranularity,
    weekdaySessionMinutes: settings.weekdaySessionMinutes,
    weekendSessionMinutes: settings.weekendSessionMinutes,
    baseFlightMinutes: 60,
  };

  console.log("\nSession templates");
  check(
    "60-min flight on a weekday = 120-min session",
    sessionLengthFor(60, 2, config) === 120,
    String(sessionLengthFor(60, 2, config)),
  );
  check(
    "60-min flight on a Saturday = 90-min session",
    sessionLengthFor(60, 6, config) === 90,
    String(sessionLengthFor(60, 6, config)),
  );
  check(
    "90-min flight on a weekday = 150-min session (fixed overhead)",
    sessionLengthFor(90, 3, config) === 150,
    String(sessionLengthFor(90, 3, config)),
  );

  /* ------------------------------ Build inputs ---------------------------- */

  const aircraftRows = await db.select().from(t.aircraft);
  const instructorRows = await db
    .select()
    .from(t.users)
    .where(eq(t.users.role, "INSTRUCTOR"));
  const bookingRows = await db
    .select()
    .from(t.bookings)
    .where(
      inArray(t.bookings.status, ["REQUESTED", "CONFIRMED", "COMPLETED"]),
    );
  const blockRows = await db.select().from(t.aircraftBlocks);
  const availRows = await db.select().from(t.instructorAvailability);
  const unavailRows = await db.select().from(t.instructorUnavailability);

  const spread = (
    map: Map<string, Interval[]>,
    start: Date,
    end: Date,
  ) => {
    let cursor = isoDateInZone(start, tz);
    const endDate = isoDateInZone(end, tz);
    const startMin = toZoned(start, tz).minutes;
    const endMin = toZoned(end, tz).minutes;
    if (cursor === endDate) {
      const list = map.get(cursor) ?? [];
      list.push({ start: startMin, end: endMin === 0 ? 1440 : endMin });
      map.set(cursor, list);
      return;
    }
    const first = map.get(cursor) ?? [];
    first.push({ start: startMin, end: 1440 });
    map.set(cursor, first);
    for (let g = 0; g < 60; g++) {
      cursor = addDaysISO(cursor, 1);
      if (cursor >= endDate) break;
      map.set(cursor, [{ start: 0, end: 1440 }]);
    }
    if (endMin > 0) {
      const last = map.get(endDate) ?? [];
      last.push({ start: 0, end: endMin });
      map.set(endDate, last);
    }
  };

  const acBusy = new Map<string, Map<string, Interval[]>>();
  const inBusy = new Map<string, Map<string, Interval[]>>();
  for (const a of aircraftRows) acBusy.set(a.id, new Map());
  for (const i of instructorRows) inBusy.set(i.id, new Map());

  for (const b of bookingRows) {
    spread(acBusy.get(b.aircraftId)!, b.startTime, b.endTime);
    if (b.instructorId) spread(inBusy.get(b.instructorId)!, b.startTime, b.endTime);
  }
  for (const b of blockRows) spread(acBusy.get(b.aircraftId)!, b.startTime, b.endTime);
  for (const u of unavailRows) spread(inBusy.get(u.instructorId)!, u.startTime, u.endTime);

  const patterns = new Map<string, Map<number, Interval[]>>();
  for (const r of availRows) {
    const byDay = patterns.get(r.instructorId) ?? new Map<number, Interval[]>();
    const list = byDay.get(r.dayOfWeek) ?? [];
    list.push({ start: r.startMinute, end: r.endMinute });
    byDay.set(r.dayOfWeek, list);
    patterns.set(r.instructorId, byDay);
  }

  const aircraftInputs: AircraftInput[] = aircraftRows.map((a) => ({
    id: a.id,
    tailNumber: a.tailNumber,
    type: a.type,
    typeCode: a.typeCode,
    hourlyRate: Number(a.hourlyRate),
    busyByDate: acBusy.get(a.id)!,
    groundedDates: new Set<string>(),
    permanentlyUnavailable: a.status !== "AIRWORTHY",
  }));

  const instructorInputs: InstructorInput[] = instructorRows.map((i) => ({
    id: i.id,
    name: `${i.firstName} ${i.lastName}`,
    weeklyPattern: patterns.get(i.id) ?? new Map(),
    busyByDate: inBusy.get(i.id)!,
  }));

  /* ------------------------- The scenario from the brief ------------------ */
  // "Fly with Mike in one of the PA-28s, Saturdays all day or Wednesdays
  //  after 4pm, 1h30 session, over the next three months."

  const mike = instructorRows.find((i) => i.firstName === "Mike")!;
  const pa28 = aircraftRows.filter((a) => a.typeCode === "PA28");

  console.log("\nScenario: Mike, PA-28s, Sat all day / Wed after 16:00, next 90 days");
  const t0 = performance.now();
  const result = findSlots(
    {
      aircraftIds: pa28.map((a) => a.id),
      typeCodes: [],
      instructorIds: [mike.id],
      soloOnly: false,
      daysOfWeek: [3, 6],
      earliestMinute: 8 * 60,
      latestMinute: 20 * 60,
      dateFrom: today,
      dateTo,
      flightMinutes: 60,
      sessionMinutes: 90,
      maxResults: 200,
    },
    aircraftInputs,
    instructorInputs,
    config,
  );
  const elapsed = performance.now() - t0;

  console.log(
    `  → ${result.totalFound} slots across ${result.daysScanned} days in ${elapsed.toFixed(1)}ms`,
  );
  check("returns results", result.slots.length > 0);
  check("search completes under 100ms", elapsed < 100, `${elapsed.toFixed(1)}ms`);

  check(
    "every slot is on a Wednesday or Saturday",
    result.slots.every((s) => [3, 6].includes(dayOfWeekForISO(s.date))),
  );
  check(
    "every slot uses a PA-28",
    result.slots.every((s) => pa28.some((a) => a.id === s.aircraftId)),
  );
  check(
    "every slot is with Mike",
    result.slots.every((s) => s.instructorId === mike.id),
  );
  check(
    "every slot is exactly 90 minutes",
    result.slots.every((s) => s.endMinute - s.startMinute === 90),
  );
  check(
    "every slot snaps to a 15-minute boundary",
    result.slots.every((s) => s.startMinute % 15 === 0),
  );

  // No slot may collide with an existing booking on the same aircraft.
  let collisions = 0;
  for (const slot of result.slots) {
    const busy = acBusy.get(slot.aircraftId)?.get(slot.date) ?? [];
    if (busy.some((b) => slot.startMinute < b.end && b.start < slot.endMinute)) {
      collisions++;
    }
  }
  check("no slot collides with an aircraft booking", collisions === 0, `${collisions} collisions`);

  let instrCollisions = 0;
  for (const slot of result.slots) {
    if (!slot.instructorId) continue;
    const busy = inBusy.get(slot.instructorId)?.get(slot.date) ?? [];
    if (busy.some((b) => slot.startMinute < b.end && b.start < slot.endMinute)) {
      instrCollisions++;
    }
  }
  check(
    "no slot collides with an instructor commitment",
    instrCollisions === 0,
    `${instrCollisions} collisions`,
  );

  let outsidePattern = 0;
  for (const slot of result.slots) {
    if (!slot.instructorId) continue;
    const windows = patterns.get(slot.instructorId)?.get(dayOfWeekForISO(slot.date)) ?? [];
    if (!windows.some((w) => slot.startMinute >= w.start && slot.endMinute <= w.end)) {
      outsidePattern++;
    }
  }
  check(
    "no slot falls outside the instructor's working hours",
    outsidePattern === 0,
    `${outsidePattern} outside`,
  );

  check(
    "results are sorted by descending score",
    result.slots.every((s, i) => i === 0 || result.slots[i - 1].score >= s.score),
  );

  // Mike's holiday must be respected.
  const holiday = unavailRows.find((u) => u.instructorId === mike.id);
  if (holiday) {
    const hs = holiday.startTime.getTime();
    const he = holiday.endTime.getTime();
    const inHoliday = result.slots.filter((s) => {
      const st = new Date(s.startsAt).getTime();
      return st >= hs && st < he;
    });
    check("no slot lands inside the instructor's holiday", inHoliday.length === 0, `${inHoliday.length} found`);
  }

  /* ----------------------- Time-of-day constraint ------------------------- */

  console.log("\nScenario: after 16:00 only");
  const evening = findSlots(
    {
      aircraftIds: [],
      typeCodes: [],
      instructorIds: [],
      soloOnly: false,
      daysOfWeek: [],
      earliestMinute: 16 * 60,
      latestMinute: 20 * 60,
      dateFrom: today,
      dateTo: addDaysISO(today, 30),
      flightMinutes: 60,
      sessionMinutes: null,
      maxResults: 100,
    },
    aircraftInputs,
    instructorInputs,
    config,
  );
  console.log(`  → ${evening.totalFound} slots`);
  check(
    "no slot starts before 16:00",
    evening.slots.every((s) => s.startMinute >= 16 * 60),
  );
  check(
    "no slot ends after 20:00",
    evening.slots.every((s) => s.endMinute <= 20 * 60),
  );
  check(
    "weekend slots use the 90-minute template",
    evening.slots
      .filter((s) => [0, 6].includes(dayOfWeekForISO(s.date)))
      .every((s) => s.sessionMinutes === 90),
  );
  check(
    "weekday slots use the 120-minute template",
    evening.slots
      .filter((s) => ![0, 6].includes(dayOfWeekForISO(s.date)))
      .every((s) => s.sessionMinutes === 120),
  );

  /* -------------------------- Maintenance block --------------------------- */

  console.log("\nScenario: aircraft with a maintenance block");
  const block = blockRows[0];
  const blocked = findSlots(
    {
      aircraftIds: [block.aircraftId],
      typeCodes: [],
      instructorIds: [],
      soloOnly: true,
      daysOfWeek: [],
      earliestMinute: 8 * 60,
      latestMinute: 20 * 60,
      dateFrom: isoDateInZone(block.startTime, tz),
      dateTo: isoDateInZone(block.endTime, tz),
      flightMinutes: 60,
      sessionMinutes: null,
      maxResults: 100,
    },
    aircraftInputs,
    instructorInputs,
    config,
  );
  const insideBlock = blocked.slots.filter((s) => {
    const st = new Date(s.startsAt).getTime();
    return st >= block.startTime.getTime() && st < block.endTime.getTime();
  });
  check(
    "no slot is offered during the maintenance block",
    insideBlock.length === 0,
    `${insideBlock.length} found`,
  );

  /* ------------------------------ Impossible ------------------------------ */

  console.log("\nScenario: impossible constraints");
  const impossible = findSlots(
    {
      aircraftIds: ["00000000-0000-0000-0000-000000000000"],
      typeCodes: [],
      instructorIds: [],
      soloOnly: true,
      daysOfWeek: [],
      earliestMinute: 8 * 60,
      latestMinute: 20 * 60,
      dateFrom: today,
      dateTo: addDaysISO(today, 7),
      flightMinutes: 60,
      sessionMinutes: null,
      maxResults: 10,
    },
    aircraftInputs,
    instructorInputs,
    config,
  );
  check("returns a diagnostic rather than an empty list", impossible.diagnostic !== null);

  const tooLong = findSlots(
    {
      aircraftIds: [],
      typeCodes: [],
      instructorIds: [],
      soloOnly: true,
      daysOfWeek: [],
      earliestMinute: 8 * 60,
      latestMinute: 20 * 60,
      dateFrom: today,
      dateTo: addDaysISO(today, 14),
      flightMinutes: 60,
      sessionMinutes: 16 * 60,
      maxResults: 10,
    },
    aircraftInputs,
    instructorInputs,
    config,
  );
  check("a session longer than the operating day yields nothing", tooLong.slots.length === 0);

  /* --------------------------- Timezone handling -------------------------- */

  console.log("\nTimezone round-trip");
  const probe = instantAt(today, 9 * 60 + 30, tz);
  check(
    "09:30 local round-trips through UTC storage",
    toZoned(probe, tz).minutes === 9 * 60 + 30,
    formatMinutes(toZoned(probe, tz).minutes),
  );
  const winter = instantAt("2026-01-15", 9 * 60, tz);
  const summer = instantAt("2026-07-15", 9 * 60, tz);
  check(
    "09:00 holds across the DST boundary",
    toZoned(winter, tz).minutes === 540 && toZoned(summer, tz).minutes === 540,
  );

  /* ------------------------------- Sample --------------------------------- */

  console.log("\nTop 5 results for the headline scenario:");
  for (const slot of result.slots.slice(0, 5)) {
    console.log(
      `  ${slot.date}  ${formatMinutes(slot.startMinute)}–${formatMinutes(slot.endMinute)}  ` +
        `${slot.tailNumber.padEnd(7)} ${slot.instructorName}  (score ${slot.score.toFixed(0)})`,
    );
  }

  console.log(
    failures === 0
      ? `\n✓ All checks passed.\n`
      : `\n✗ ${failures} check(s) failed.\n`,
  );
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
