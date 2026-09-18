"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { db } from "@/db";
import * as t from "@/db/schema";
import { isStaff, requireUser } from "@/lib/rbac";
import type { ActionResult } from "./bookings";

/* --------------------------- Syllabus progress ---------------------------- */

const progressSchema = z.object({
  studentId: z.string().uuid(),
  exerciseId: z.string().uuid(),
  completed: z.boolean(),
});

export async function setExerciseProgress(
  input: unknown,
): Promise<ActionResult> {
  const user = await requireUser();
  if (user.role !== "INSTRUCTOR" && !isStaff(user.role)) {
    return { ok: false, message: "Only instructors can sign off exercises." };
  }

  const parsed = progressSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid request." };
  const { studentId, exerciseId, completed } = parsed.data;

  const [existing] = await db
    .select()
    .from(t.studentProgress)
    .where(
      and(
        eq(t.studentProgress.studentId, studentId),
        eq(t.studentProgress.exerciseId, exerciseId),
      ),
    )
    .limit(1);

  const values = {
    completed,
    completedAt: completed ? new Date() : null,
    instructorId: completed ? user.id : null,
  };

  if (existing) {
    await db
      .update(t.studentProgress)
      .set(values)
      .where(eq(t.studentProgress.id, existing.id));
  } else {
    await db
      .insert(t.studentProgress)
      .values({ studentId, exerciseId, ...values });
  }

  revalidatePath(`/students/${studentId}`);
  revalidatePath("/students");
  return {
    ok: true,
    message: completed ? "Exercise signed off." : "Sign-off removed.",
  };
}

/* ------------------------------- User admin ------------------------------- */

const userSchema = z.object({
  id: z.string().uuid().optional(),
  email: z.string().email(),
  firstName: z.string().min(1).max(60),
  lastName: z.string().min(1).max(60),
  role: z.enum(["OWNER", "ADMIN", "INSTRUCTOR", "STUDENT", "MECHANIC"]),
  phone: z.string().max(40).optional().nullable(),
  licenceType: z.string().max(40).optional().nullable(),
  instructorRatings: z.string().max(120).optional().nullable(),
  medicalExpiry: z.string().optional().nullable(),
  soloCleared: z.boolean().default(false),
  active: z.boolean().default(true),
  addressLine1: z.string().max(120).optional().nullable(),
  city: z.string().max(60).optional().nullable(),
  postcode: z.string().max(20).optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
  /** Only used when creating, or when explicitly resetting. */
  password: z.string().min(8).max(100).optional().nullable(),
});

export async function saveUser(input: unknown): Promise<ActionResult> {
  const actor = await requireUser();
  if (!isStaff(actor.role)) {
    return { ok: false, message: "Only school staff can manage people." };
  }

  const parsed = userSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: "Check the details and try again." };
  }
  const data = parsed.data;

  // Only an owner may create or promote another owner.
  if (data.role === "OWNER" && actor.role !== "OWNER") {
    return { ok: false, message: "Only the owner can assign the owner role." };
  }

  const values = {
    email: data.email.toLowerCase().trim(),
    firstName: data.firstName.trim(),
    lastName: data.lastName.trim(),
    role: data.role,
    phone: data.phone || null,
    licenceType: data.licenceType || null,
    instructorRatings: data.instructorRatings || null,
    medicalExpiry: data.medicalExpiry || null,
    soloCleared: data.soloCleared,
    active: data.active,
    addressLine1: data.addressLine1 || null,
    city: data.city || null,
    postcode: data.postcode || null,
    notes: data.notes || null,
  };

  try {
    if (data.id) {
      await db.update(t.users).set(values).where(eq(t.users.id, data.id));
      if (data.password) {
        await db
          .update(t.users)
          .set({ passwordHash: await bcrypt.hash(data.password, 10) })
          .where(eq(t.users.id, data.id));
      }
    } else {
      if (!data.password) {
        return { ok: false, message: "Set an initial password." };
      }
      await db.insert(t.users).values({
        ...values,
        passwordHash: await bcrypt.hash(data.password, 10),
      });
    }
  } catch {
    return { ok: false, message: "That email address is already in use." };
  }

  revalidatePath("/settings");
  revalidatePath("/students");
  revalidatePath("/instructors");
  return { ok: true, message: "Saved." };
}

export async function setUserActive(
  userId: string,
  active: boolean,
): Promise<ActionResult> {
  const actor = await requireUser();
  if (!isStaff(actor.role)) {
    return { ok: false, message: "Only school staff can do that." };
  }
  if (userId === actor.id) {
    return { ok: false, message: "You can't deactivate your own account." };
  }

  await db.update(t.users).set({ active }).where(eq(t.users.id, userId));
  revalidatePath("/settings");
  return {
    ok: true,
    message: active ? "Account reactivated." : "Account deactivated.",
  };
}

/* -------------------------- Instructor availability ----------------------- */

const availabilitySchema = z.object({
  instructorId: z.string().uuid(),
  windows: z
    .array(
      z.object({
        dayOfWeek: z.number().int().min(0).max(6),
        startMinute: z.number().int().min(0).max(1440),
        endMinute: z.number().int().min(0).max(1440),
      }),
    )
    .max(30),
});

/** Replaces an instructor's whole weekly pattern in one write. */
export async function setInstructorAvailability(
  input: unknown,
): Promise<ActionResult> {
  const actor = await requireUser();
  const parsed = availabilitySchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid availability." };

  const { instructorId, windows } = parsed.data;

  // An instructor may edit their own pattern; staff may edit anyone's.
  if (!isStaff(actor.role) && actor.id !== instructorId) {
    return { ok: false, message: "You can only change your own availability." };
  }

  for (const w of windows) {
    if (w.endMinute <= w.startMinute) {
      return {
        ok: false,
        message: "Each window must end after it starts.",
      };
    }
  }

  await db.transaction(async (tx) => {
    await tx
      .delete(t.instructorAvailability)
      .where(eq(t.instructorAvailability.instructorId, instructorId));
    if (windows.length > 0) {
      await tx
        .insert(t.instructorAvailability)
        .values(windows.map((w) => ({ instructorId, ...w })));
    }
  });

  revalidatePath("/instructors");
  revalidatePath("/schedule/search");
  return { ok: true, message: "Availability updated." };
}

const unavailabilitySchema = z.object({
  instructorId: z.string().uuid(),
  startsAt: z.string(),
  endsAt: z.string(),
  kind: z.enum(["HOLIDAY", "SICK", "GROUND_DUTY", "OTHER"]),
  reason: z.string().max(200).optional().nullable(),
});

export async function createUnavailability(
  input: unknown,
): Promise<ActionResult> {
  const actor = await requireUser();
  const parsed = unavailabilitySchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Check the dates." };

  const { instructorId, startsAt, endsAt, kind, reason } = parsed.data;
  if (!isStaff(actor.role) && actor.id !== instructorId) {
    return { ok: false, message: "You can only block out your own diary." };
  }

  const start = new Date(startsAt);
  const end = new Date(endsAt);
  if (end <= start) {
    return { ok: false, message: "The end must be after the start." };
  }

  await db.insert(t.instructorUnavailability).values({
    instructorId,
    startTime: start,
    endTime: end,
    kind,
    reason: reason || null,
  });

  revalidatePath("/instructors");
  revalidatePath("/schedule/search");
  return { ok: true, message: "Time blocked out." };
}

export async function deleteUnavailability(id: string): Promise<ActionResult> {
  const actor = await requireUser();

  const [row] = await db
    .select()
    .from(t.instructorUnavailability)
    .where(eq(t.instructorUnavailability.id, id))
    .limit(1);
  if (!row) return { ok: false, message: "That entry no longer exists." };

  if (!isStaff(actor.role) && actor.id !== row.instructorId) {
    return { ok: false, message: "You can only change your own diary." };
  }

  await db
    .delete(t.instructorUnavailability)
    .where(eq(t.instructorUnavailability.id, id));

  revalidatePath("/instructors");
  revalidatePath("/schedule/search");
  return { ok: true, message: "Removed." };
}
