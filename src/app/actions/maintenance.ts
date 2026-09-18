"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import * as t from "@/db/schema";
import { canManageMaintenance, isStaff, requireUser } from "@/lib/rbac";
import type { ActionResult } from "./bookings";

const logSchema = z.object({
  aircraftId: z.string().uuid(),
  kind: z.enum([
    "DEFECT",
    "REPAIR",
    "INSPECTION",
    "SCHEDULED_CHECK",
    "OIL_CHANGE",
  ]),
  description: z.string().min(3).max(2000),
  hoursAtService: z.string().optional().nullable(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  groundsAircraft: z.boolean().default(false),
});

/**
 * Adds a tech-log entry. An entry marked as grounding immediately takes the
 * aircraft out of service, which the timeline and slot search both honour.
 */
export async function createMaintenanceLog(
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser();
  if (!canManageMaintenance(user.role)) {
    return { ok: false, message: "You can't write to the tech log." };
  }

  const parsed = logSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Fill in a description and a date." };
  }
  const data = parsed.data;

  await db.transaction(async (tx) => {
    await tx.insert(t.maintenanceLogs).values({
      aircraftId: data.aircraftId,
      kind: data.kind,
      description: data.description,
      hoursAtService: data.hoursAtService || null,
      date: data.date,
      mechanicId: user.id,
      resolved: !data.groundsAircraft,
      groundsAircraft: data.groundsAircraft,
    });

    if (data.groundsAircraft) {
      await tx
        .update(t.aircraft)
        .set({ status: "MAINTENANCE" })
        .where(eq(t.aircraft.id, data.aircraftId));
    }
  });

  revalidatePath("/aircraft");
  revalidatePath(`/aircraft/${data.aircraftId}`);
  revalidatePath("/dashboard");
  revalidatePath("/schedule");
  return { ok: true, message: "Tech log entry saved." };
}

export async function resolveMaintenanceLog(
  logId: string,
): Promise<ActionResult> {
  const user = await requireUser();
  if (!canManageMaintenance(user.role)) {
    return { ok: false, message: "You can't sign off defects." };
  }

  const [log] = await db
    .select()
    .from(t.maintenanceLogs)
    .where(eq(t.maintenanceLogs.id, logId))
    .limit(1);
  if (!log) return { ok: false, message: "That entry no longer exists." };

  await db
    .update(t.maintenanceLogs)
    .set({ resolved: true })
    .where(eq(t.maintenanceLogs.id, logId));

  // Return the aircraft to service only when nothing else is grounding it.
  const remaining = await db
    .select()
    .from(t.maintenanceLogs)
    .where(eq(t.maintenanceLogs.aircraftId, log.aircraftId));

  const stillGrounded = remaining.some(
    (l) => l.groundsAircraft && !l.resolved && l.id !== logId,
  );

  if (!stillGrounded) {
    await db
      .update(t.aircraft)
      .set({ status: "AIRWORTHY" })
      .where(eq(t.aircraft.id, log.aircraftId));
  }

  revalidatePath("/aircraft");
  revalidatePath(`/aircraft/${log.aircraftId}`);
  revalidatePath("/schedule");
  return {
    ok: true,
    message: stillGrounded
      ? "Signed off — the aircraft stays grounded by another open defect."
      : "Signed off and returned to service.",
  };
}

const statusSchema = z.object({
  aircraftId: z.string().uuid(),
  status: z.enum(["AIRWORTHY", "MAINTENANCE", "GROUNDED"]),
});

export async function setAircraftStatus(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  if (!canManageMaintenance(user.role)) {
    return { ok: false, message: "You can't change aircraft status." };
  }
  const parsed = statusSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid status." };

  await db
    .update(t.aircraft)
    .set({ status: parsed.data.status })
    .where(eq(t.aircraft.id, parsed.data.aircraftId));

  revalidatePath("/aircraft");
  revalidatePath(`/aircraft/${parsed.data.aircraftId}`);
  revalidatePath("/schedule");
  revalidatePath("/dashboard");
  return { ok: true, message: "Aircraft status updated." };
}

const aircraftSchema = z.object({
  id: z.string().uuid().optional(),
  tailNumber: z.string().min(2).max(12),
  type: z.string().min(2).max(80),
  typeCode: z.string().min(2).max(12),
  seats: z.coerce.number().int().min(1).max(20),
  totalHours: z.string(),
  maintenanceDueAt: z.string().optional().nullable(),
  nextCheckLabel: z.string().max(60).optional().nullable(),
  hourlyRate: z.string(),
  notes: z.string().max(1000).optional().nullable(),
});

export async function saveAircraft(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  if (!isStaff(user.role)) {
    return { ok: false, message: "Only school staff can edit the fleet." };
  }

  const parsed = aircraftSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Check the aircraft details." };
  }
  const data = parsed.data;

  const values = {
    tailNumber: data.tailNumber.toUpperCase().trim(),
    type: data.type,
    typeCode: data.typeCode.toUpperCase().trim(),
    seats: data.seats,
    totalHours: data.totalHours,
    maintenanceDueAt: data.maintenanceDueAt || null,
    nextCheckLabel: data.nextCheckLabel || null,
    hourlyRate: data.hourlyRate,
    notes: data.notes || null,
  };

  try {
    if (data.id) {
      await db.update(t.aircraft).set(values).where(eq(t.aircraft.id, data.id));
    } else {
      await db.insert(t.aircraft).values(values);
    }
  } catch {
    return { ok: false, message: "That tail number is already on the fleet." };
  }

  revalidatePath("/aircraft");
  revalidatePath("/schedule");
  return { ok: true, message: "Aircraft saved." };
}

const blockSchema = z.object({
  aircraftId: z.string().uuid(),
  startsAt: z.string(),
  endsAt: z.string(),
  reason: z.string().min(2).max(200),
});

/** Books an aircraft out of service for a window — a hangar slot, a trip away. */
export async function createAircraftBlock(
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser();
  if (!canManageMaintenance(user.role)) {
    return { ok: false, message: "You can't block out aircraft." };
  }

  const parsed = blockSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Check the dates." };

  const start = new Date(parsed.data.startsAt);
  const end = new Date(parsed.data.endsAt);
  if (end <= start) {
    return { ok: false, message: "The end must be after the start." };
  }

  await db.insert(t.aircraftBlocks).values({
    aircraftId: parsed.data.aircraftId,
    startTime: start,
    endTime: end,
    reason: parsed.data.reason,
  });

  revalidatePath("/aircraft");
  revalidatePath(`/aircraft/${parsed.data.aircraftId}`);
  revalidatePath("/schedule");
  return { ok: true, message: "Aircraft blocked out." };
}

export async function deleteAircraftBlock(id: string): Promise<ActionResult> {
  const user = await requireUser();
  if (!canManageMaintenance(user.role)) {
    return { ok: false, message: "You can't remove blocks." };
  }
  await db.delete(t.aircraftBlocks).where(eq(t.aircraftBlocks.id, id));
  revalidatePath("/aircraft");
  revalidatePath("/schedule");
  return { ok: true, message: "Block removed." };
}
