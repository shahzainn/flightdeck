"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import * as t from "@/db/schema";
import { canManageBilling, requireUser } from "@/lib/rbac";
import { getSettings } from "@/lib/queries";
import { isoDateInZone, addDaysISO } from "@/lib/time";
import { num } from "@/lib/utils";
import type { ActionResult } from "./bookings";

const INSTRUCTOR_RATE = 55;

export type UninvoicedFlight = {
  bookingId: string;
  date: string;
  description: string;
  hours: number;
  aircraftRate: number;
  aircraftTotal: number;
  instructorTotal: number;
  total: number;
};

/**
 * Completed flights for a student that haven't been billed yet.
 *
 * A flight is "billed" once an invoice line references it, so re-running this
 * never double-charges.
 */
export async function getUninvoicedFlights(
  studentId: string,
): Promise<UninvoicedFlight[]> {
  const user = await requireUser();
  if (!canManageBilling(user.role)) return [];

  const settings = await getSettings();

  const billed = await db
    .select({ bookingId: t.invoiceLines.bookingId })
    .from(t.invoiceLines);
  const billedIds = new Set(
    billed.map((b) => b.bookingId).filter((id): id is string => id !== null),
  );

  const rows = await db
    .select({
      booking: t.bookings,
      tailNumber: t.aircraft.tailNumber,
      hourlyRate: t.aircraft.hourlyRate,
    })
    .from(t.bookings)
    .innerJoin(t.aircraft, eq(t.bookings.aircraftId, t.aircraft.id))
    .where(
      and(
        eq(t.bookings.studentId, studentId),
        eq(t.bookings.status, "COMPLETED"),
      ),
    )
    .orderBy(desc(t.bookings.startTime));

  return rows
    .filter((r) => !billedIds.has(r.booking.id))
    .map((r) => {
      const hours = r.booking.flightMinutes / 60;
      const rate = num(r.hourlyRate);
      const aircraftTotal = hours * rate;
      const instructorTotal = r.booking.instructorId
        ? hours * INSTRUCTOR_RATE
        : 0;
      return {
        bookingId: r.booking.id,
        date: isoDateInZone(r.booking.startTime, settings.timezone),
        description: `${r.tailNumber} — ${r.booking.lessonName ?? "Flight"}`,
        hours,
        aircraftRate: rate,
        aircraftTotal,
        instructorTotal,
        total: aircraftTotal + instructorTotal,
      };
    });
}

const createSchema = z.object({
  studentId: z.string().uuid(),
  bookingIds: z.array(z.string().uuid()).min(1),
  dueInDays: z.coerce.number().int().min(0).max(180).default(14),
  notes: z.string().max(500).optional().nullable(),
});

/** Builds an invoice from a set of completed, unbilled flights. */
export async function createInvoice(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  if (!canManageBilling(user.role)) {
    return { ok: false, message: "You can't raise invoices." };
  }

  const parsed = createSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Select at least one flight to bill." };
  }
  const { studentId, bookingIds, dueInDays, notes } = parsed.data;

  const settings = await getSettings();
  const todayISO = isoDateInZone(new Date(), settings.timezone);

  const rows = await db
    .select({
      booking: t.bookings,
      tailNumber: t.aircraft.tailNumber,
      hourlyRate: t.aircraft.hourlyRate,
    })
    .from(t.bookings)
    .innerJoin(t.aircraft, eq(t.bookings.aircraftId, t.aircraft.id))
    .where(inArray(t.bookings.id, bookingIds));

  if (rows.length === 0) {
    return { ok: false, message: "Those flights could not be found." };
  }
  if (rows.some((r) => r.booking.studentId !== studentId)) {
    return { ok: false, message: "Those flights belong to another student." };
  }

  // Guard against billing the same flight twice.
  const alreadyBilled = await db
    .select({ bookingId: t.invoiceLines.bookingId })
    .from(t.invoiceLines)
    .where(inArray(t.invoiceLines.bookingId, bookingIds));
  if (alreadyBilled.length > 0) {
    return {
      ok: false,
      message: "One or more of those flights has already been invoiced.",
    };
  }

  const lines = rows.flatMap((r) => {
    const hours = r.booking.flightMinutes / 60;
    const rate = num(r.hourlyRate);
    const out = [
      {
        bookingId: r.booking.id,
        description: `${r.tailNumber} — ${r.booking.lessonName ?? "Flight"} (${isoDateInZone(r.booking.startTime, settings.timezone)})`,
        quantity: hours.toFixed(2),
        unitPrice: rate.toFixed(2),
        total: (hours * rate).toFixed(2),
      },
    ];
    if (r.booking.instructorId) {
      out.push({
        bookingId: r.booking.id,
        description: `Instructor time — ${r.booking.lessonName ?? "Flight"}`,
        quantity: hours.toFixed(2),
        unitPrice: INSTRUCTOR_RATE.toFixed(2),
        total: (hours * INSTRUCTOR_RATE).toFixed(2),
      });
    }
    return out;
  });

  const amount = lines.reduce((sum, l) => sum + Number(l.total), 0);

  // Next number in sequence, derived from what already exists.
  const existing = await db
    .select({ number: t.invoices.number })
    .from(t.invoices);
  const highest = existing.reduce((max, row) => {
    const n = Number.parseInt(row.number.replace(/\D/g, ""), 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 1000);

  const [invoice] = await db
    .insert(t.invoices)
    .values({
      number: `INV-${highest + 1}`,
      studentId,
      amount: amount.toFixed(2),
      status: "DRAFT",
      issuedDate: todayISO,
      dueDate: addDaysISO(todayISO, dueInDays),
      notes: notes || null,
    })
    .returning();

  await db
    .insert(t.invoiceLines)
    .values(lines.map((l) => ({ ...l, invoiceId: invoice.id })));

  revalidatePath("/invoices");
  revalidatePath("/dashboard");
  revalidatePath(`/students/${studentId}`);
  return { ok: true, message: `${invoice.number} created.` };
}

const statusSchema = z.object({
  invoiceId: z.string().uuid(),
  status: z.enum(["DRAFT", "SENT", "PAID", "OVERDUE", "VOID"]),
});

export async function setInvoiceStatus(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  if (!canManageBilling(user.role)) {
    return { ok: false, message: "You can't change invoice status." };
  }

  const parsed = statusSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid status." };

  const settings = await getSettings();
  const todayISO = isoDateInZone(new Date(), settings.timezone);

  await db
    .update(t.invoices)
    .set({
      status: parsed.data.status,
      paidDate: parsed.data.status === "PAID" ? todayISO : null,
    })
    .where(eq(t.invoices.id, parsed.data.invoiceId));

  revalidatePath("/invoices");
  revalidatePath("/dashboard");
  return { ok: true, message: "Invoice updated." };
}

export async function deleteInvoice(invoiceId: string): Promise<ActionResult> {
  const user = await requireUser();
  if (!canManageBilling(user.role)) {
    return { ok: false, message: "You can't delete invoices." };
  }

  const [invoice] = await db
    .select()
    .from(t.invoices)
    .where(eq(t.invoices.id, invoiceId))
    .limit(1);
  if (!invoice) return { ok: false, message: "That invoice no longer exists." };
  if (invoice.status === "PAID") {
    return {
      ok: false,
      message: "Paid invoices can't be deleted — void it instead.",
    };
  }

  await db.delete(t.invoices).where(eq(t.invoices.id, invoiceId));

  revalidatePath("/invoices");
  revalidatePath("/dashboard");
  return { ok: true, message: "Invoice deleted." };
}
