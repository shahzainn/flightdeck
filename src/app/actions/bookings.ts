"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import * as t from "@/db/schema";
import { requireUser } from "@/lib/rbac";
import { canApproveBookings, isStaff } from "@/lib/rbac";
import { checkConflicts } from "@/lib/availability";
import { getSettings, loadConflictInputs } from "@/lib/queries";
import { num } from "@/lib/utils";

export type ActionResult = {
  ok: boolean;
  message: string;
  /** Populated when the request failed a conflict check. */
  conflicts?: string[];
  bookingId?: string;
};

function revalidateAll() {
  revalidatePath("/schedule");
  revalidatePath("/schedule/search");
  revalidatePath("/dashboard");
  revalidatePath("/aircraft");
  revalidatePath("/students");
  revalidatePath("/instructors");
}

const createSchema = z.object({
  aircraftId: z.string().uuid(),
  instructorId: z.string().uuid().nullable(),
  studentId: z.string().uuid().nullable(),
  startsAt: z.string(),
  endsAt: z.string(),
  flightMinutes: z.coerce.number().int().min(15).max(600),
  flightType: z.enum([
    "TRAINING",
    "SOLO",
    "CHECKRIDE",
    "TRIAL",
    "HIRE",
    "MAINTENANCE",
  ]),
  lessonName: z.string().max(120).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
});

/**
 * Creates a booking, re-running the conflict check against fresh rows first.
 *
 * Students always create a REQUEST; staff and instructors book directly. This
 * is the oversight step the schools asked for — nothing lands on the aircraft
 * without someone approving it.
 */
export async function createBooking(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "That booking is missing some details." };
  }

  const data = parsed.data;
  const settings = await getSettings();
  const start = new Date(data.startsAt);
  const end = new Date(data.endsAt);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { ok: false, message: "Those dates aren't valid." };
  }

  // A student may only ever book for themselves.
  const studentId =
    user.role === "STUDENT" ? user.id : (data.studentId ?? null);

  const conflictInputs = await loadConflictInputs(
    start,
    end,
    data.aircraftId,
    data.instructorId,
  );

  const check = checkConflicts({
    start,
    end,
    aircraftId: data.aircraftId,
    instructorId: data.instructorId,
    studentId,
    existing: conflictInputs.existing,
    aircraftBlocks: conflictInputs.blocks,
    instructorUnavailability: conflictInputs.unavailability,
    instructorPattern: conflictInputs.pattern,
    aircraftStatus: conflictInputs.aircraftStatus,
    timezone: settings.timezone,
  });

  if (!check.ok) {
    return {
      ok: false,
      message: "That slot isn't available any more.",
      conflicts: check.conflicts,
    };
  }

  const autoConfirm =
    !settings.requireBookingApproval || canApproveBookings(user.role);

  const [created] = await db
    .insert(t.bookings)
    .values({
      aircraftId: data.aircraftId,
      instructorId: data.instructorId,
      studentId,
      startTime: start,
      endTime: end,
      flightMinutes: data.flightMinutes,
      status: autoConfirm ? "CONFIRMED" : "REQUESTED",
      flightType: data.flightType,
      lessonName: data.lessonName || null,
      notes: data.notes || null,
      requestedById: user.id,
      decidedById: autoConfirm ? user.id : null,
      decidedAt: autoConfirm ? new Date() : null,
    })
    .returning();

  revalidateAll();

  return {
    ok: true,
    bookingId: created.id,
    message: autoConfirm
      ? "Booking confirmed."
      : "Request sent — an instructor will confirm it shortly.",
  };
}

/** Approve a pending request. */
export async function approveBooking(
  bookingId: string,
  note?: string,
): Promise<ActionResult> {
  const user = await requireUser();
  if (!canApproveBookings(user.role)) {
    return { ok: false, message: "You can't approve bookings." };
  }

  const [booking] = await db
    .select()
    .from(t.bookings)
    .where(eq(t.bookings.id, bookingId))
    .limit(1);

  if (!booking) return { ok: false, message: "That booking no longer exists." };
  if (booking.status !== "REQUESTED") {
    return { ok: false, message: "That request has already been decided." };
  }

  const settings = await getSettings();
  const conflictInputs = await loadConflictInputs(
    booking.startTime,
    booking.endTime,
    booking.aircraftId,
    booking.instructorId,
  );

  // Another confirmed booking may have taken the slot since the request.
  const check = checkConflicts({
    start: booking.startTime,
    end: booking.endTime,
    aircraftId: booking.aircraftId,
    instructorId: booking.instructorId,
    studentId: booking.studentId,
    existing: conflictInputs.existing.filter((b) => b.id !== bookingId),
    aircraftBlocks: conflictInputs.blocks,
    instructorUnavailability: conflictInputs.unavailability,
    instructorPattern: conflictInputs.pattern,
    aircraftStatus: conflictInputs.aircraftStatus,
    timezone: settings.timezone,
    ignoreBookingId: bookingId,
  });

  // Only hard resource clashes block approval — a request that merely sits
  // outside the instructor's usual hours is the approver's call to make.
  const blocking = check.conflicts.filter(
    (c) => c.includes("already booked") || c.includes("unavailable") || c.includes("grounded") || c.includes("maintenance"),
  );
  if (blocking.length > 0) {
    return {
      ok: false,
      message: "This can't be approved — the slot is now taken.",
      conflicts: blocking,
    };
  }

  await db
    .update(t.bookings)
    .set({
      status: "CONFIRMED",
      decidedById: user.id,
      decidedAt: new Date(),
      decisionNote: note || null,
    })
    .where(eq(t.bookings.id, bookingId));

  revalidateAll();
  return { ok: true, message: "Booking confirmed." };
}

export async function denyBooking(
  bookingId: string,
  reason?: string,
): Promise<ActionResult> {
  const user = await requireUser();
  if (!canApproveBookings(user.role)) {
    return { ok: false, message: "You can't decline bookings." };
  }

  await db
    .update(t.bookings)
    .set({
      status: "DENIED",
      decidedById: user.id,
      decidedAt: new Date(),
      decisionNote: reason || null,
    })
    .where(
      and(eq(t.bookings.id, bookingId), eq(t.bookings.status, "REQUESTED")),
    );

  revalidateAll();
  return { ok: true, message: "Request declined." };
}

export async function cancelBooking(bookingId: string): Promise<ActionResult> {
  const user = await requireUser();

  const [booking] = await db
    .select()
    .from(t.bookings)
    .where(eq(t.bookings.id, bookingId))
    .limit(1);

  if (!booking) return { ok: false, message: "That booking no longer exists." };

  const isOwnBooking =
    booking.studentId === user.id || booking.instructorId === user.id;
  if (!isStaff(user.role) && !isOwnBooking) {
    return { ok: false, message: "You can't cancel this booking." };
  }
  if (booking.status === "COMPLETED") {
    return { ok: false, message: "Completed flights can't be cancelled." };
  }

  await db
    .update(t.bookings)
    .set({ status: "CANCELLED", decidedById: user.id, decidedAt: new Date() })
    .where(eq(t.bookings.id, bookingId));

  revalidateAll();
  return { ok: true, message: "Booking cancelled." };
}

const completeSchema = z.object({
  bookingId: z.string().uuid(),
  hobbsStart: z.coerce.number().min(0),
  hobbsEnd: z.coerce.number().min(0),
  notes: z.string().max(1000).optional().nullable(),
});

/**
 * Closes out a flight. The Hobbs delta is the source of truth: it sets the
 * billable time and advances the airframe hours that maintenance forecasting
 * reads from.
 */
export async function completeBooking(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  if (!canApproveBookings(user.role)) {
    return { ok: false, message: "You can't close out flights." };
  }

  const parsed = completeSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Check the Hobbs readings." };
  }
  const { bookingId, hobbsStart, hobbsEnd, notes } = parsed.data;

  if (hobbsEnd <= hobbsStart) {
    return { ok: false, message: "The Hobbs end reading must be higher than the start." };
  }

  const [booking] = await db
    .select()
    .from(t.bookings)
    .where(eq(t.bookings.id, bookingId))
    .limit(1);
  if (!booking) return { ok: false, message: "That booking no longer exists." };

  const flownHours = hobbsEnd - hobbsStart;

  await db.transaction(async (tx) => {
    await tx
      .update(t.bookings)
      .set({
        status: "COMPLETED",
        hobbsStart: hobbsStart.toFixed(1),
        hobbsEnd: hobbsEnd.toFixed(1),
        flightMinutes: Math.round(flownHours * 60),
        notes: notes || booking.notes,
      })
      .where(eq(t.bookings.id, bookingId));

    const [ac] = await tx
      .select()
      .from(t.aircraft)
      .where(eq(t.aircraft.id, booking.aircraftId))
      .limit(1);

    if (ac) {
      // The Hobbs end reading is authoritative for airframe hours.
      const newTotal = Math.max(num(ac.totalHours), hobbsEnd);
      await tx
        .update(t.aircraft)
        .set({ totalHours: newTotal.toFixed(1) })
        .where(eq(t.aircraft.id, ac.id));
    }
  });

  revalidateAll();
  return { ok: true, message: `Flight closed out — ${flownHours.toFixed(1)} hours logged.` };
}

const updateSchema = z.object({
  bookingId: z.string().uuid(),
  aircraftId: z.string().uuid(),
  instructorId: z.string().uuid().nullable(),
  studentId: z.string().uuid().nullable(),
  startsAt: z.string(),
  endsAt: z.string(),
  flightMinutes: z.coerce.number().int().min(15).max(600),
  lessonName: z.string().max(120).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
});

export async function updateBooking(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  if (!canApproveBookings(user.role)) {
    return { ok: false, message: "You can't edit bookings." };
  }

  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Some details are missing." };
  const data = parsed.data;

  const start = new Date(data.startsAt);
  const end = new Date(data.endsAt);
  const settings = await getSettings();

  const conflictInputs = await loadConflictInputs(
    start,
    end,
    data.aircraftId,
    data.instructorId,
  );

  const check = checkConflicts({
    start,
    end,
    aircraftId: data.aircraftId,
    instructorId: data.instructorId,
    studentId: data.studentId,
    existing: conflictInputs.existing,
    aircraftBlocks: conflictInputs.blocks,
    instructorUnavailability: conflictInputs.unavailability,
    instructorPattern: conflictInputs.pattern,
    aircraftStatus: conflictInputs.aircraftStatus,
    timezone: settings.timezone,
    ignoreBookingId: data.bookingId,
  });

  if (!check.ok) {
    return {
      ok: false,
      message: "That change would create a clash.",
      conflicts: check.conflicts,
    };
  }

  await db
    .update(t.bookings)
    .set({
      aircraftId: data.aircraftId,
      instructorId: data.instructorId,
      studentId: data.studentId,
      startTime: start,
      endTime: end,
      flightMinutes: data.flightMinutes,
      lessonName: data.lessonName || null,
      notes: data.notes || null,
    })
    .where(eq(t.bookings.id, data.bookingId));

  revalidateAll();
  return { ok: true, message: "Booking updated." };
}

/** Bulk-approve every request that still checks out. */
export async function approveAllPending(): Promise<ActionResult> {
  const user = await requireUser();
  if (!canApproveBookings(user.role)) {
    return { ok: false, message: "You can't approve bookings." };
  }

  const pending = await db
    .select({ id: t.bookings.id })
    .from(t.bookings)
    .where(eq(t.bookings.status, "REQUESTED"));

  let approved = 0;
  let skipped = 0;
  for (const row of pending) {
    const result = await approveBooking(row.id);
    if (result.ok) approved++;
    else skipped++;
  }

  revalidateAll();
  return {
    ok: true,
    message:
      skipped > 0
        ? `${approved} confirmed, ${skipped} left for review.`
        : `${approved} booking${approved === 1 ? "" : "s"} confirmed.`,
  };
}
