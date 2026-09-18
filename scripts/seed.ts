/**
 * Demo dataset: 3 aircraft, 2 instructors, 5 students, plus the staff accounts
 * needed to exercise every role. Everything is generated relative to the date
 * the seed runs, so the schedule always looks live.
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { sql } from "drizzle-orm";
import { getDb } from "../src/db/client";
import * as s from "../src/db/schema";
import {
  addDaysISO,
  dayOfWeekForISO,
  instantAt,
  isWeekend,
  isoDateInZone,
} from "../src/lib/time";

const TZ = "Europe/London";
const PASSWORD = "demo1234";

/** Deterministic PRNG so repeated seeds produce the same demo. */
function makeRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}
const rand = makeRandom(20260803);
const pick = <T>(arr: T[]): T => arr[Math.floor(rand() * arr.length)];

async function main() {
  const db = getDb();
  const hash = await bcrypt.hash(PASSWORD, 10);
  const todayISO = isoDateInZone(new Date(), TZ);

  console.log("→ Clearing existing data…");
  await db.execute(sql`
    truncate table
      ${s.invoiceLines}, ${s.invoices}, ${s.studentProgress},
      ${s.syllabusExercises}, ${s.bookings}, ${s.maintenanceLogs},
      ${s.aircraftBlocks}, ${s.instructorAvailability},
      ${s.instructorUnavailability}, ${s.aircraft}, ${s.users},
      ${s.schoolSettings}
    restart identity cascade
  `);

  /* ---------------------------- School settings --------------------------- */

  const [settings] = await db
    .insert(s.schoolSettings)
    .values({
      name: "Wycombe Air Centre",
      icaoCode: "EGTB",
      timezone: TZ,
      currency: "GBP",
      dayStartMinute: 8 * 60,
      dayEndMinute: 20 * 60,
      slotGranularity: 15,
      weekdaySessionMinutes: 120,
      weekendSessionMinutes: 90,
      maintenanceWarningHours: "10",
      requireBookingApproval: true,
      vatRate: "20",
    })
    .returning();

  /* -------------------------------- People -------------------------------- */

  await db
    .insert(s.users)
    .values({
      email: "owner@wycombeair.co.uk",
      passwordHash: hash,
      firstName: "James",
      lastName: "Corrigan",
      role: "OWNER",
      phone: "+44 7700 900112",
      city: "High Wycombe",
      postcode: "HP14 3JF",
    });

  const [admin] = await db
    .insert(s.users)
    .values({
      email: "admin@wycombeair.co.uk",
      passwordHash: hash,
      firstName: "Ellie",
      lastName: "Marsden",
      role: "ADMIN",
      phone: "+44 7700 900118",
      city: "High Wycombe",
      postcode: "HP12 4BX",
    })
    .returning();

  const [mechanic] = await db
    .insert(s.users)
    .values({
      email: "engineering@wycombeair.co.uk",
      passwordHash: hash,
      firstName: "Dave",
      lastName: "Pritchard",
      role: "MECHANIC",
      phone: "+44 7700 900133",
      notes: "Part-145 licensed engineer. On site Tue/Thu.",
    })
    .returning();

  const instructorRows = await db
    .insert(s.users)
    .values([
      {
        email: "mike@wycombeair.co.uk",
        passwordHash: hash,
        firstName: "Mike",
        lastName: "Hollis",
        role: "INSTRUCTOR" as const,
        phone: "+44 7700 900201",
        instructorRatings: "FI(A), IR(A), CRI",
        notes: "Chief Flying Instructor. Full-time, weekdays plus Saturdays.",
      },
      {
        email: "sarah@wycombeair.co.uk",
        passwordHash: hash,
        firstName: "Sarah",
        lastName: "Whitfield",
        role: "INSTRUCTOR" as const,
        phone: "+44 7700 900202",
        instructorRatings: "FI(A), CRI",
        notes: "Part-time. Airline FO — available midweek evenings and weekends.",
      },
    ])
    .returning();

  const [mike, sarah] = instructorRows;

  const studentRows = await db
    .insert(s.users)
    .values([
      {
        email: "alex@example.com",
        passwordHash: hash,
        firstName: "Alex",
        lastName: "Nwoye",
        role: "STUDENT" as const,
        phone: "+44 7700 900301",
        licenceType: "PPL(A)",
        medicalExpiry: addDaysISO(todayISO, 420),
        soloCleared: true,
        accountBalance: "480.00",
        addressLine1: "14 Kingsmead Road",
        city: "High Wycombe",
        postcode: "HP11 1JL",
        notes: "Solo cleared. Working towards qualifying cross-country.",
      },
      {
        email: "priya@example.com",
        passwordHash: hash,
        firstName: "Priya",
        lastName: "Raman",
        role: "STUDENT" as const,
        phone: "+44 7700 900302",
        licenceType: "PPL(A)",
        medicalExpiry: addDaysISO(todayISO, 260),
        soloCleared: true,
        accountBalance: "1250.00",
        addressLine1: "8 Amersham Hill",
        city: "High Wycombe",
        postcode: "HP13 6NQ",
        notes: "Weekends only — works in London during the week.",
      },
      {
        email: "tom@example.com",
        passwordHash: hash,
        firstName: "Tom",
        lastName: "Beckett",
        role: "STUDENT" as const,
        phone: "+44 7700 900303",
        licenceType: "LAPL(A)",
        medicalExpiry: addDaysISO(todayISO, 45),
        soloCleared: false,
        accountBalance: "-215.00",
        addressLine1: "42 Desborough Avenue",
        city: "High Wycombe",
        postcode: "HP11 2RN",
        notes: "Medical expires soon — flag at next booking.",
      },
      {
        email: "hannah@example.com",
        passwordHash: hash,
        firstName: "Hannah",
        lastName: "Ellis",
        role: "STUDENT" as const,
        phone: "+44 7700 900304",
        licenceType: "PPL(A)",
        medicalExpiry: addDaysISO(todayISO, 610),
        soloCleared: false,
        accountBalance: "760.00",
        addressLine1: "3 Marlow Hill",
        city: "High Wycombe",
        postcode: "HP11 1TA",
        notes: "Started February. Progressing well through circuits.",
      },
      {
        email: "callum@example.com",
        passwordHash: hash,
        firstName: "Callum",
        lastName: "Reid",
        role: "STUDENT" as const,
        phone: "+44 7700 900305",
        licenceType: "PPL(A)",
        medicalExpiry: addDaysISO(todayISO, 330),
        soloCleared: true,
        accountBalance: "0.00",
        addressLine1: "27 Hughenden Road",
        city: "High Wycombe",
        postcode: "HP13 5DX",
        notes: "Nearing skills test. Needs 2 more solo cross-country hours.",
      },
    ])
    .returning();

  /* ------------------------------- Aircraft ------------------------------- */

  const aircraftRows = await db
    .insert(s.aircraft)
    .values([
      {
        tailNumber: "G-BXKW",
        type: "Cessna 172S Skyhawk",
        typeCode: "C172",
        seats: 4,
        status: "AIRWORTHY" as const,
        totalHours: "3421.4",
        maintenanceDueAt: "3450.0",
        maintenanceDueDate: addDaysISO(todayISO, 96),
        nextCheckLabel: "50hr Check",
        hourlyRate: "185.00",
        notes: "G1000 glass cockpit. Preferred for IR training.",
      },
      {
        tailNumber: "G-OPAM",
        type: "Piper PA-28-161 Warrior II",
        typeCode: "PA28",
        seats: 4,
        status: "AIRWORTHY" as const,
        totalHours: "8104.2",
        maintenanceDueAt: "8150.0",
        maintenanceDueDate: addDaysISO(todayISO, 152),
        nextCheckLabel: "100hr / Annual",
        hourlyRate: "165.00",
        notes: "Workhorse of the fleet. Steam gauges.",
      },
      {
        tailNumber: "G-CDFU",
        type: "Piper PA-28-181 Archer III",
        typeCode: "PA28",
        seats: 4,
        status: "AIRWORTHY" as const,
        totalHours: "5288.6",
        maintenanceDueAt: "5294.0",
        maintenanceDueDate: addDaysISO(todayISO, 38),
        nextCheckLabel: "50hr Check",
        hourlyRate: "175.00",
        notes: "Approaching 50hr check — booked into the hangar shortly.",
      },
    ])
    .returning();

  const [kw, pam, dfu] = aircraftRows;

  /* -------------------------- Instructor patterns ------------------------- */

  const availability: (typeof s.instructorAvailability.$inferInsert)[] = [];

  // Mike — full time, Monday to Friday plus Saturday mornings.
  for (const dow of [1, 2, 3, 4, 5]) {
    availability.push({
      instructorId: mike.id,
      dayOfWeek: dow,
      startMinute: 8 * 60,
      endMinute: 18 * 60,
    });
  }
  availability.push({
    instructorId: mike.id,
    dayOfWeek: 6,
    startMinute: 8 * 60,
    endMinute: 16 * 60,
  });

  // Sarah — part time: midweek afternoons/evenings and full weekends.
  availability.push(
    {
      instructorId: sarah.id,
      dayOfWeek: 3,
      startMinute: 12 * 60,
      endMinute: 20 * 60,
    },
    {
      instructorId: sarah.id,
      dayOfWeek: 4,
      startMinute: 9 * 60,
      endMinute: 17 * 60,
    },
    {
      instructorId: sarah.id,
      dayOfWeek: 5,
      startMinute: 9 * 60,
      endMinute: 17 * 60,
    },
    {
      instructorId: sarah.id,
      dayOfWeek: 6,
      startMinute: 8 * 60,
      endMinute: 18 * 60,
    },
    {
      instructorId: sarah.id,
      dayOfWeek: 0,
      startMinute: 9 * 60,
      endMinute: 16 * 60,
    },
  );

  await db.insert(s.instructorAvailability).values(availability);

  // A holiday and a ground-duty block, so the search has real gaps to respect.
  const holidayStart = addDaysISO(todayISO, 21);
  await db.insert(s.instructorUnavailability).values([
    {
      instructorId: mike.id,
      startTime: instantAt(holidayStart, 0, TZ),
      endTime: instantAt(addDaysISO(holidayStart, 7), 0, TZ),
      kind: "HOLIDAY",
      reason: "Annual leave",
    },
    {
      instructorId: sarah.id,
      startTime: instantAt(addDaysISO(todayISO, 10), 9 * 60, TZ),
      endTime: instantAt(addDaysISO(todayISO, 10), 13 * 60, TZ),
      kind: "GROUND_DUTY",
      reason: "Ground school — Air Law",
    },
  ]);

  /* ------------------------------ Maintenance ----------------------------- */

  await db.insert(s.maintenanceLogs).values([
    {
      aircraftId: kw.id,
      kind: "SCHEDULED_CHECK",
      description:
        "50hr check completed. Oil and filter changed, compressions all within limits (78/80, 76/80, 79/80, 77/80). Tyres serviceable.",
      hoursAtService: "3400.0",
      date: addDaysISO(todayISO, -34),
      mechanicId: mechanic.id,
      resolved: true,
    },
    {
      aircraftId: kw.id,
      kind: "DEFECT",
      description:
        "Pilot reported intermittent flicker on the #2 comm radio during PTT. Bench-tested, traced to a chafed loom behind the panel. Re-terminated and secured.",
      hoursAtService: "3416.8",
      date: addDaysISO(todayISO, -9),
      mechanicId: mechanic.id,
      resolved: true,
    },
    {
      aircraftId: pam.id,
      kind: "INSPECTION",
      description:
        "ARC renewal inspection. All AD compliance verified, no findings. Certificate issued.",
      hoursAtService: "8060.0",
      date: addDaysISO(todayISO, -71),
      mechanicId: mechanic.id,
      resolved: true,
    },
    {
      aircraftId: pam.id,
      kind: "DEFECT",
      description:
        "Left main tyre showing cord on the inboard shoulder. Replaced tyre and tube, brake wear checked and within limits.",
      hoursAtService: "8098.5",
      date: addDaysISO(todayISO, -5),
      mechanicId: mechanic.id,
      resolved: true,
    },
    {
      aircraftId: dfu.id,
      kind: "DEFECT",
      description:
        "Vacuum pump output reading low at high RPM. Monitoring — pump has 480hrs since new. Order placed for replacement to fit at the next 50hr.",
      hoursAtService: "5281.2",
      date: addDaysISO(todayISO, -3),
      mechanicId: mechanic.id,
      resolved: false,
      groundsAircraft: false,
    },
    {
      aircraftId: dfu.id,
      kind: "OIL_CHANGE",
      description: "Routine oil and filter change. Filter cut and inspected, no metal found.",
      hoursAtService: "5262.0",
      date: addDaysISO(todayISO, -26),
      mechanicId: mechanic.id,
      resolved: true,
    },
  ]);

  // G-CDFU goes into the hangar for its 50hr check in just over a fortnight.
  const checkStart = addDaysISO(todayISO, 16);
  await db.insert(s.aircraftBlocks).values([
    {
      aircraftId: dfu.id,
      startTime: instantAt(checkStart, 8 * 60, TZ),
      endTime: instantAt(addDaysISO(checkStart, 2), 18 * 60, TZ),
      reason: "50hr check + vacuum pump replacement",
    },
  ]);

  /* -------------------------------- Syllabus ------------------------------ */

  const exerciseData = [
    ["Ex.1", "Aircraft Familiarisation"],
    ["Ex.4", "Effects of Controls"],
    ["Ex.5", "Taxiing"],
    ["Ex.6", "Straight and Level"],
    ["Ex.7", "Climbing"],
    ["Ex.8", "Descending"],
    ["Ex.9", "Turning"],
    ["Ex.10a", "Slow Flight"],
    ["Ex.10b", "Stalling"],
    ["Ex.11", "Spin Avoidance"],
    ["Ex.12", "Take-off and Climb to Downwind"],
    ["Ex.13", "Circuit, Approach and Landing"],
    ["Ex.14", "First Solo"],
    ["Ex.15", "Advanced Turning"],
    ["Ex.16", "Forced Landing Without Power"],
    ["Ex.17", "Precautionary Landing"],
    ["Ex.18a", "Navigation"],
    ["Ex.18b", "Navigation at Lower Levels"],
    ["Ex.18c", "Radio Navigation"],
    ["Ex.19", "Basic Instrument Flight"],
  ];

  const exercises = await db
    .insert(s.syllabusExercises)
    .values(
      exerciseData.map(([code, name], i) => ({ code, name, order: i + 1 })),
    )
    .returning();

  // How far each student has progressed through the syllabus.
  const progressDepth: Record<string, number> = {
    [studentRows[0].id]: 16, // Alex — nearly there
    [studentRows[1].id]: 13, // Priya
    [studentRows[2].id]: 6, // Tom — early
    [studentRows[3].id]: 10, // Hannah
    [studentRows[4].id]: 19, // Callum — pre-test
  };

  const progressValues: (typeof s.studentProgress.$inferInsert)[] = [];
  for (const student of studentRows) {
    const depth = progressDepth[student.id] ?? 0;
    exercises.forEach((ex, i) => {
      const completed = i < depth;
      progressValues.push({
        studentId: student.id,
        exerciseId: ex.id,
        completed,
        completedAt: completed
          ? instantAt(addDaysISO(todayISO, -(depth - i) * 6), 12 * 60, TZ)
          : null,
        instructorId: completed ? (i % 2 === 0 ? mike.id : sarah.id) : null,
      });
    });
  }
  await db.insert(s.studentProgress).values(progressValues);

  /* -------------------------------- Bookings ------------------------------ */

  const lessons = [
    "Ex.13 — Circuits",
    "Ex.12 — Take-off & Climb",
    "Ex.18a — Navigation",
    "Ex.16 — PFL Practice",
    "Ex.15 — Advanced Turning",
    "Ex.10b — Stalling",
    "Ex.19 — Instrument Appreciation",
    "Ex.18b — Low-level Nav",
  ];

  const bookingValues: (typeof s.bookings.$inferInsert)[] = [];

  const sessionFor = (dow: number, flightMinutes: number) => {
    const template = isWeekend(dow) ? 90 : 120;
    return flightMinutes + (template - 60);
  };

  /**
   * Lay down a realistic pattern across a window of days. Slots are chosen so
   * the timeline looks like a working school — busy mornings, gaps midweek,
   * near-full weekends — rather than an evenly-spaced grid.
   */
  const startTimesByDay: Record<number, number[]> = {
    0: [9 * 60, 11 * 60, 13 * 60 + 30], // Sun
    1: [9 * 60, 13 * 60], // Mon
    2: [10 * 60, 14 * 60], // Tue
    3: [9 * 60 + 30, 16 * 60], // Wed
    4: [9 * 60, 12 * 60, 15 * 60], // Thu
    5: [9 * 60, 13 * 60], // Fri
    6: [8 * 60 + 30, 10 * 60 + 15, 12 * 60, 14 * 60, 15 * 60 + 45], // Sat
  };

  for (let offset = -28; offset <= 45; offset++) {
    const date = addDaysISO(todayISO, offset);
    const dow = dayOfWeekForISO(date);
    const starts = startTimesByDay[dow] ?? [];

    for (const start of starts) {
      // Not every slot is taken — leave genuine gaps for the finder to surface.
      const density = offset < 0 ? 0.85 : offset < 14 ? 0.62 : 0.28;
      if (rand() > density) continue;

      const ac = pick(aircraftRows);
      const flightMinutes = pick([60, 60, 60, 90, 45]);
      const sessionMinutes = sessionFor(dow, flightMinutes);

      // Instructors only take what their pattern allows.
      const instructor =
        dow === 0 || (dow === 3 && start >= 12 * 60)
          ? sarah
          : dow === 6
            ? pick([mike, sarah])
            : start >= 17 * 60
              ? sarah
              : pick([mike, mike, sarah]);

      const instructorWindows = availability.filter(
        (a) => a.instructorId === instructor.id && a.dayOfWeek === dow,
      );
      const fits = instructorWindows.some(
        (w) => start >= w.startMinute && start + sessionMinutes <= w.endMinute,
      );
      if (!fits) continue;

      // Skip anything that would collide with what we have already placed.
      const startAt = instantAt(date, start, TZ);
      const endAt = instantAt(date, start + sessionMinutes, TZ);
      const collides = bookingValues.some((b) => {
        const bs = (b.startTime as Date).getTime();
        const be = (b.endTime as Date).getTime();
        const overlap = startAt.getTime() < be && bs < endAt.getTime();
        return (
          overlap &&
          (b.aircraftId === ac.id || b.instructorId === instructor.id)
        );
      });
      if (collides) continue;

      const student = pick(studentRows);
      const isPast = offset < 0;
      const isSolo = rand() > 0.82 && student.soloCleared;

      const hobbsStart = Number.parseFloat(ac.totalHours) - rand() * 40;

      bookingValues.push({
        aircraftId: ac.id,
        instructorId: isSolo ? null : instructor.id,
        studentId: student.id,
        startTime: startAt,
        endTime: endAt,
        flightMinutes,
        status: isPast
          ? rand() > 0.06
            ? "COMPLETED"
            : "CANCELLED"
          : offset <= 10 && rand() > 0.22
            ? "CONFIRMED"
            : rand() > 0.55
              ? "REQUESTED"
              : "CONFIRMED",
        flightType: isSolo ? "SOLO" : "TRAINING",
        lessonName: isSolo ? "Solo consolidation" : pick(lessons),
        hobbsStart: isPast ? hobbsStart.toFixed(1) : null,
        hobbsEnd: isPast
          ? (hobbsStart + flightMinutes / 60).toFixed(1)
          : null,
        requestedById: student.id,
        decidedById: isPast ? admin.id : rand() > 0.4 ? admin.id : null,
      });
    }
  }

  const insertedBookings = await db
    .insert(s.bookings)
    .values(bookingValues)
    .returning();

  console.log(`  ${insertedBookings.length} bookings`);

  /* -------------------------------- Invoices ------------------------------ */

  const completed = insertedBookings.filter((b) => b.status === "COMPLETED");
  const byStudent = new Map<string, typeof completed>();
  for (const b of completed) {
    if (!b.studentId) continue;
    const list = byStudent.get(b.studentId) ?? [];
    list.push(b);
    byStudent.set(b.studentId, list);
  }

  const rateOf = new Map(
    aircraftRows.map((a) => [a.id, Number.parseFloat(a.hourlyRate)]),
  );
  const INSTRUCTOR_RATE = 55;

  let invoiceSeq = 1041;
  for (const [studentId, flights] of byStudent) {
    // Group each student's completed flights into a couple of invoices.
    const chunks: (typeof flights)[] = [];
    for (let i = 0; i < flights.length; i += 3) {
      chunks.push(flights.slice(i, i + 3));
    }

    for (const [chunkIndex, chunk] of chunks.entries()) {
      if (chunk.length === 0) continue;
      const issued = isoDateInZone(chunk[0].startTime, TZ);

      const lines = chunk.flatMap((b) => {
        const hours = b.flightMinutes / 60;
        const rate = rateOf.get(b.aircraftId) ?? 165;
        const ac = aircraftRows.find((a) => a.id === b.aircraftId);
        const out: (typeof s.invoiceLines.$inferInsert)[] = [
          {
            invoiceId: "",
            bookingId: b.id,
            description: `${ac?.tailNumber} — ${b.lessonName ?? "Flight"} (${isoDateInZone(b.startTime, TZ)})`,
            quantity: hours.toFixed(2),
            unitPrice: rate.toFixed(2),
            total: (hours * rate).toFixed(2),
          },
        ];
        if (b.instructorId) {
          out.push({
            invoiceId: "",
            bookingId: b.id,
            description: `Instructor time — ${b.lessonName ?? "Flight"}`,
            quantity: hours.toFixed(2),
            unitPrice: INSTRUCTOR_RATE.toFixed(2),
            total: (hours * INSTRUCTOR_RATE).toFixed(2),
          });
        }
        return out;
      });

      const amount = lines.reduce((sum, l) => sum + Number(l.total), 0);
      const dueDate = addDaysISO(issued, 14);
      const overdue = dueDate < todayISO;

      const status: (typeof s.invoiceStatus.enumValues)[number] =
        chunkIndex === chunks.length - 1 && !overdue
          ? rand() > 0.5
            ? "SENT"
            : "PAID"
          : overdue
            ? rand() > 0.65
              ? "OVERDUE"
              : "PAID"
            : "PAID";

      const [invoice] = await db
        .insert(s.invoices)
        .values({
          number: `INV-${invoiceSeq++}`,
          studentId,
          amount: amount.toFixed(2),
          status,
          issuedDate: issued,
          dueDate,
          paidDate: status === "PAID" ? addDaysISO(issued, 6) : null,
        })
        .returning();

      await db
        .insert(s.invoiceLines)
        .values(lines.map((l) => ({ ...l, invoiceId: invoice.id })));
    }
  }

  const invoiceCount = await db.select().from(s.invoices);

  console.log(`  ${invoiceCount.length} invoices`);
  console.log(`  ${aircraftRows.length} aircraft, ${instructorRows.length} instructors, ${studentRows.length} students`);
  console.log(`\n✓ Seed complete for ${settings.name}.`);
  console.log(`\n  Sign in with any of these — password: ${PASSWORD}\n`);
  console.log(`    owner@wycombeair.co.uk        Owner`);
  console.log(`    admin@wycombeair.co.uk        Administrator`);
  console.log(`    mike@wycombeair.co.uk         Instructor`);
  console.log(`    sarah@wycombeair.co.uk        Instructor`);
  console.log(`    engineering@wycombeair.co.uk  Engineer`);
  console.log(`    alex@example.com              Student\n`);

  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
